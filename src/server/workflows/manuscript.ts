import type { AppDb } from '@/server/db/client';
import { getOutlineNode, updateOutlineNode } from '@/server/db/repositories/outline';
import { recordChange } from '@/server/revisions/record';
import { indexChapter, type EmbedFn } from '@/server/retrieval/indexer';
import { generationBlocked } from '@/server/outline/lock';
import { logger } from '@/server/logging/logger';
import { countWords, normalizeManuscript } from '@/lib/manuscript';

export interface SaveManuscriptResult {
  ok: boolean;
  /** 直接给用户看的一句话 */
  message: string;
  words: number;
  /** 索引是否重建成功；失败不影响正文保存 */
  indexed: boolean;
}

/**
 * 人工保存正文。
 * 与生成走同一条落库路径（同一张表、同一套版本历史），区别只在 `editedBy` 记 human，
 * 这样重生成时能认出「这段是作者改过的」并拦一道（REQ-011）。
 */
export async function saveManuscript(
  db: AppDb,
  projectId: string,
  chapterId: string,
  rawText: string,
  options: { embed?: EmbedFn } = {},
): Promise<SaveManuscriptResult> {
  const node = getOutlineNode(db, chapterId);
  if (!node || node.level !== 'chapter' || node.projectId !== projectId) {
    return { ok: false, message: '章节不存在', words: 0, indexed: false };
  }

  const blocked = generationBlocked(node);
  if (blocked) return { ok: false, message: blocked, words: 0, indexed: false };

  const before = (node.payload ?? {}) as Record<string, unknown>;
  const text = normalizeManuscript(rawText);
  const words = countWords(text);
  const payload: Record<string, unknown> = {
    ...before,
    manuscript: { text, words, editedAt: new Date().toISOString(), editedBy: 'human' },
  };

  updateOutlineNode(db, chapterId, { payload });
  recordChange(db, {
    projectId,
    entityType: 'outline.chapter',
    entityId: chapterId,
    source: 'human',
    before,
    after: payload,
    note: text ? '人工修改正文' : '清空正文',
  });

  // 手改后必须重建索引，否则召回的还是旧文本；但索引失败不能把稿子回滚掉
  try {
    const title = typeof before.title === 'string' ? before.title : '';
    const purpose = typeof before.purpose === 'string' ? before.purpose : '';
    const indexable = [title, purpose, text].filter(Boolean).join('\n\n');
    await indexChapter(db, projectId, chapterId, indexable, options.embed);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    logger.warn('manuscript.reindex.failed', { projectId, chapterId, words, err: error });
    return { ok: true, message: `已保存 ${words} 字，但索引重建失败：${reason}`, words, indexed: false };
  }

  return { ok: true, message: `已保存 ${words} 字`, words, indexed: true };
}
