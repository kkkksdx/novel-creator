import type { AppDb } from '@/server/db/client';
import { buildOutlineContext } from '@/server/outline/context';
import { generationBlocked } from '@/server/outline/lock';
import { updateOutlineNode } from '@/server/db/repositories/outline';
import { listBibleEntities } from '@/server/db/repositories/bible';
import { replaceBeats } from '@/server/db/repositories/beats';
import { replaceReviewFindings } from '@/server/db/repositories/review-findings';
import { replaceLedger } from '@/server/db/repositories/state-ledgers';
import { recordChange } from '@/server/revisions/record';
import { chapterIssues } from '@/server/ai/roles/outliner';
import { generateBeats, withChapterIndex } from '@/server/ai/roles/beat';
import { generateReview } from '@/server/ai/roles/critic';
import { generateLedger } from '@/server/ai/roles/continuity';
import { repairChapter } from '@/server/ai/repair';
import { createGateway } from '@/server/ai/gateway';
import type { Completer } from '@/server/ai/orchestrate';
import { createDeepSeekTransport } from '@/server/ai/transport';
import { BUDGET_PER_OUTLINE_MICROS, loadAiConfig } from '@/server/ai/config';
import { assertBudget, estimateCostMicros } from '@/server/ai/budget';
import { summarizeLedger } from '@/domain/state';
import { logError, logger } from '@/server/logging/logger';

export type ChapterActionKind = 'beats' | 'review' | 'ledger' | 'repair';

export interface ActionResult {
  ok: boolean;
  message: string;
}

export interface RunOptions {
  /** 客户端断开时触发，透传给模型调用 */
  signal?: AbortSignal;
  /** 测试注入；不传则走真实模型 */
  complete?: Completer;
}

export const ACTION_LABEL: Record<ChapterActionKind, string> = {
  beats: '生成节拍',
  review: '审校',
  ledger: '状态回写',
  repair: '一键修',
};

function draftTextOf(node: { payload: Record<string, unknown> }): string {
  const manuscript = (node.payload.manuscript ?? {}) as Record<string, unknown>;
  return typeof manuscript.text === 'string' ? manuscript.text : '';
}

/**
 * 四个长动作的统一入口：SSE 路由与 server action 共用这一份实现，
 * 避免两条路径的行为漂移。
 */
export async function runChapterAction(
  db: AppDb,
  projectId: string,
  chapterId: string,
  kind: ChapterActionKind,
  options: RunOptions = {},
): Promise<ActionResult> {
  const context = buildOutlineContext(db, projectId);
  if (!context) return { ok: false, message: '项目不存在' };

  const position = context.chapterNodes.findIndex((node) => node.id === chapterId);
  const node = context.chapterNodes[position];
  const chapter = context.chapters[position];
  if (!node || !chapter) return { ok: false, message: '章节不存在' };

  const blocked = generationBlocked(node);
  if (blocked) return { ok: false, message: blocked };

  if (kind === 'repair' && (!context.premise || !context.arc)) {
    return { ok: false, message: '种子或故事弧不完整，先补齐再修' };
  }
  if (kind === 'beats' && !chapter.purpose.trim()) {
    return { ok: false, message: '这一章还没有目的，先生成章节大纲' };
  }

  const needsDraft = kind === 'review' || kind === 'ledger';
  const draftText = draftTextOf(node as unknown as { payload: Record<string, unknown> });
  if (needsDraft && !draftText.trim()) {
    return { ok: false, message: '这一章还没有正文，先生成正文' };
  }

  let complete = options.complete;
  if (!complete) {
    const config = loadAiConfig();
    if (!config.apiKey) {
      return { ok: false, message: `未配置 DEEPSEEK_API_KEY，无法${ACTION_LABEL[kind]}` };
    }

    const estimate = estimateCostMicros(
      [{ role: 'user', content: draftText || JSON.stringify(chapter) }],
      2_000,
      config,
    );
    try {
      assertBudget(db, projectId, BUDGET_PER_OUTLINE_MICROS, estimate);
    } catch (error) {
      logger.warn('budget.rejected', { projectId, chapterId, kind, err: error });
      return { ok: false, message: error instanceof Error ? error.message : '超出预算' };
    }

    const gateway = createGateway({
      config,
      transport: createDeepSeekTransport(config),
      db,
      projectId,
      signal: options.signal,
    });
    complete = gateway.complete;
  }

  try {
    switch (kind) {
      case 'beats': {
        const result = await generateBeats(complete, chapter);
        if (!result.value) {
          return { ok: false, message: `节拍生成失败：${result.issues.map((i) => i.message).join('；') || '模型没有给出可用节拍'}` };
        }
        const beats = withChapterIndex(result.value, chapter.index);
        replaceBeats(db, projectId, chapterId, beats);
        recordChange(db, {
          projectId,
          entityType: 'outline.chapter',
          entityId: chapterId,
          source: 'agent',
          before: { beatCount: null },
          after: { beatCount: beats.length, kinds: beats.map((b) => b.kind) },
          note: '生成节拍',
        });
        return { ok: true, message: `已生成 ${beats.length} 个节拍` };
      }

      case 'review': {
        const styleEntity = listBibleEntities(db, projectId, 'style')[0];
        const styleSample =
          typeof styleEntity?.payload === 'object' && styleEntity.payload
            ? String((styleEntity.payload as Record<string, unknown>).detail ?? '')
            : '';
        const result = await generateReview(complete, {
          chapterIndex: chapter.index,
          draftText,
          styleSample,
        });
        if (!result.value) {
          return { ok: false, message: `审校失败：${result.issues.map((i) => i.message).join('；') || '模型没有给出可用意见'}` };
        }
        const saved = replaceReviewFindings(db, projectId, chapterId, result.value);
        return { ok: true, message: saved.length ? `得到 ${saved.length} 条意见` : '没有发现问题' };
      }

      case 'ledger': {
        const result = await generateLedger(complete, {
          chapterIndex: chapter.index,
          draftText,
          knownCharacters: context.characters.map((c) => c.name),
        });
        if (!result.value) {
          return { ok: false, message: `状态回写失败：${result.issues.map((i) => i.message).join('；') || '模型没有给出可用状态'}` };
        }
        const saved = replaceLedger(db, projectId, chapterId, result.value);
        if (!saved) return { ok: false, message: '状态结构不合法，未写入' };
        recordChange(db, {
          projectId,
          entityType: 'outline.chapter',
          entityId: chapterId,
          source: 'agent',
          before: { ledger: null },
          after: { ledger: summarizeLedger(result.value) },
          note: '状态回写',
        });
        return { ok: true, message: `已记录 ${result.value.entries.length} 个角色的状态` };
      }

      case 'repair': {
        if (!context.premise || !context.arc) {
          return { ok: false, message: '种子或故事弧不完整，先补齐再修' };
        }
        const ruleContext = {
          profile: context.premise.profile,
          premise: context.premise,
          arc: context.arc,
          chapters: context.chapters,
          foreshadows: context.foreshadows,
          characters: context.characters,
          glossary: context.glossary,
        };
        const issues = chapterIssues(ruleContext, context.chapters, chapter.index).filter(
          (issue) => issue.field !== undefined,
        );
        if (issues.length === 0) return { ok: false, message: '这一章没有需要自动修的问题' };

        const result = await repairChapter(complete, {
          chapter,
          issues,
          validate: (candidate) =>
            chapterIssues(
              ruleContext,
              [...context.chapters.filter((c) => c.index !== chapter.index), candidate],
              chapter.index,
            ),
        });

        if (result.status !== 'repaired' || !result.chapter) {
          const remaining = result.issues.map((issue) => issue.message).join('；') || '模型未给出有效修改';
          return { ok: false, message: `模型没能修好：${remaining}` };
        }

        updateOutlineNode(db, chapterId, {
          payload: result.chapter as unknown as Record<string, unknown>,
        });
        recordChange(db, {
          projectId,
          entityType: 'outline.chapter',
          entityId: chapterId,
          source: 'agent',
          before: chapter as unknown as Record<string, unknown>,
          after: result.chapter as unknown as Record<string, unknown>,
          note: `一键修：${issues.map((i) => i.ruleId).join(',')}`,
        });
        return { ok: true, message: '已修复' };
      }
    }
  } catch (error) {
    const aborted = error instanceof Error && (error.name === 'AbortError' || error.message.includes('aborted'));
    if (aborted) {
      logger.info('chapter-action.aborted', { kind, projectId, chapterId });
      return { ok: false, message: '已中止' };
    }
    logError('chapter-action.failed', error, { kind, projectId, chapterId });
    return { ok: false, message: `模型调用失败：${error instanceof Error ? error.message : String(error)}` };
  }

  return { ok: false, message: '未知操作' };
}
