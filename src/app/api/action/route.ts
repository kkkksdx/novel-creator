import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getDb } from '@/server/db/client';
import { logError } from '@/server/logging/logger';
import {
  ACTION_LABEL,
  runChapterAction,
  type ChapterActionKind,
} from '@/server/workflows/chapter-actions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const KINDS: ChapterActionKind[] = ['beats', 'review', 'ledger', 'repair'];

interface Body {
  projectId?: string;
  chapterId?: string;
  kind?: string;
}

/**
 * 长动作的 SSE 入口：流式推送状态，客户端断开时 request.signal 触发，
 * 进而中止模型调用 —— 这是「可中断」在服务端的落点。
 */
export async function POST(request: Request): Promise<Response> {
  const body = (await request.json().catch(() => ({}))) as Body;
  const projectId = body.projectId ?? '';
  const chapterId = body.chapterId ?? '';
  const kind = body.kind as ChapterActionKind | undefined;

  if (!projectId || !chapterId || !kind || !KINDS.includes(kind)) {
    return NextResponse.json({ error: '参数不合法' }, { status: 400 });
  }

  const db = getDb();
  const encoder = new TextEncoder();
  const send = (controller: ReadableStreamDefaultController<Uint8Array>, payload: unknown) =>
    controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      send(controller, { type: 'start', label: ACTION_LABEL[kind] });

      try {
        const result = await runChapterAction(db, projectId, chapterId, kind, {
          signal: request.signal,
        });

        if (request.signal.aborted) {
          send(controller, { type: 'aborted', message: '已中止，未写入任何改动' });
        } else {
          if (result.ok) revalidatePath(`/projects/${projectId}/outline`);
          send(controller, { type: 'done', ok: result.ok, message: result.message });
        }
      } catch (error) {
        logError('action.stream.failed', error, { projectId, chapterId, kind });
        send(controller, {
          type: 'error',
          message: error instanceof Error ? error.message : String(error),
        });
      } finally {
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
