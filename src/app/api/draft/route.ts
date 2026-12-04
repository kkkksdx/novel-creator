import { NextResponse } from 'next/server';
import { getDb } from '@/server/db/client';
import { updateOutlineNode } from '@/server/db/repositories/outline';
import { listBeats, toBeat } from '@/server/db/repositories/beats';
import { listBibleEntities } from '@/server/db/repositories/bible';
import { buildOutlineContext } from '@/server/outline/context';
import { generationBlocked } from '@/server/outline/lock';
import { recordChange } from '@/server/revisions/record';
import { loadAiConfig, computeCostMicros } from '@/server/ai/config';
import { estimateTokens } from '@/server/ai/budget';
import { appendTrace } from '@/server/db/repositories/traces';
import { prompts } from '@/server/ai/prompts';
import { streamChat } from '@/server/ai/stream';
import { logError, logger } from '@/server/logging/logger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface Body {
  projectId?: string;
  chapterId?: string;
}

/** 流式写正文：SSE 推增量，结束后把全文写回章节节点 */
export async function POST(request: Request): Promise<Response> {
  const body = (await request.json().catch(() => ({}))) as Body;
  const projectId = body.projectId ?? '';
  const chapterId = body.chapterId ?? '';

  const db = getDb();
  const context = projectId ? buildOutlineContext(db, projectId) : null;
  if (!context) return NextResponse.json({ error: '项目不存在' }, { status: 404 });

  const position = context.chapterNodes.findIndex((node) => node.id === chapterId);
  const chapter = context.chapters[position];
  if (!chapter) return NextResponse.json({ error: '章节不存在' }, { status: 404 });

  const blocked = generationBlocked(context.chapterNodes[position]!);
  if (blocked) return NextResponse.json({ error: blocked }, { status: 409 });

  const config = loadAiConfig();
  if (!config.apiKey) {
    return NextResponse.json({ error: '未配置 DEEPSEEK_API_KEY' }, { status: 400 });
  }

  const beats = listBeats(db, chapterId)
    .map(toBeat)
    .filter((beat): beat is NonNullable<typeof beat> => beat !== null);

  const styleEntity = listBibleEntities(db, projectId, 'style')[0];
  const styleSample =
    typeof styleEntity?.payload === 'object' && styleEntity.payload
      ? String((styleEntity.payload as Record<string, unknown>).detail ?? '')
      : '';

  const previous = context.chapters.find((c) => c.index === chapter.index - 1);
  const previousTail = previous
    ? `${previous.title}：${previous.purpose}`
    : '';

  const messages = prompts.draft.build({
    chapterIndex: chapter.index,
    chapterTitle: chapter.title,
    purpose: chapter.purpose,
    conflict: chapter.conflict,
    cost: chapter.cost,
    pov: chapter.pov,
    time: chapter.time,
    place: chapter.place,
    cast: chapter.cast.join('、'),
    beats: beats
      .map((beat, i) => `${i + 1}. [${beat.kind === 'scene' ? '场景' : '余波'}] ${beat.goal} → ${beat.outcome}｜新信息：${beat.infoGain}`)
      .join('\n'),
    styleSample,
    previousTail,
  });

  const encoder = new TextEncoder();
  const send = (controller: ReadableStreamDefaultController<Uint8Array>, payload: unknown) =>
    controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let text = '';
      const startedAt = Date.now();
      try {
        for await (const delta of streamChat(config, { messages, signal: request.signal })) {
          text += delta;
          send(controller, { delta });
        }

        if (!text.trim()) {
          send(controller, { error: '模型没有产出内容' });
          controller.close();
          return;
        }

        const node = context.chapterNodes[position];
        const beforePayload = node?.payload ?? {};
        const words = text.replace(/\s/g, '').length;

        updateOutlineNode(db, chapterId, {
          payload: {
            ...beforePayload,
            // 整段替换，顺带清掉手改标记：从这一刻起这稿是模型写的
            manuscript: { text, words, updatedAt: new Date().toISOString(), editedBy: 'agent' },
          },
        });

        recordChange(db, {
          projectId,
          entityType: 'outline.chapter',
          entityId: chapterId,
          source: 'agent',
          before: beforePayload,
          after: { ...beforePayload, manuscript: { words } },
          note: '生成正文',
        });

        // 流式响应拿不到官方 usage，按字数估算并留痕，避免成本完全不可见
        const tokensIn = messages.reduce((sum, message) => sum + estimateTokens(message.content), 0);
        const tokensOut = estimateTokens(text);
        appendTrace(db, {
          projectId,
          role: 'writer',
          model: config.chatModel,
          inputHash: chapterId,
          inputSnapshot: null,
          tokensIn,
          tokensOut,
          costMicros: computeCostMicros(tokensIn, tokensOut, config),
          durationMs: Date.now() - startedAt,
          ok: true,
          error: null,
        });

        send(controller, { done: true, words });
        logger.info('draft.done', { projectId, chapterId, words, durationMs: Date.now() - startedAt });
        controller.close();
      } catch (error) {
        logError('draft.failed', error, {
          projectId,
          chapterId,
          durationMs: Date.now() - startedAt,
        });
        send(controller, { error: error instanceof Error ? error.message : String(error) });
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      Connection: 'keep-alive',
    },
  });
}
