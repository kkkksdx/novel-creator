import type { AppDb } from '@/server/db/client';
import type { Revision } from '@/server/db/schema';
import { getBibleEntity, updateBibleEntity } from '@/server/db/repositories/bible';
import { getOutlineNode, updateOutlineNode } from '@/server/db/repositories/outline';
import { readSnapshot, recordChange } from './record';

export interface RollbackResult {
  ok: boolean;
  message: string;
}

/**
 * 回滚 = 把 before 快照写回去，并且再记一条变更。
 * 不删除历史，历史只增不改。
 */
export function rollbackRevision(db: AppDb, revision: Revision): RollbackResult {
  const snapshot = readSnapshot(revision);
  if (!snapshot) return { ok: false, message: '这条记录是旧格式，没有快照，无法回滚' };
  if (!snapshot.before) return { ok: false, message: '这是创建操作，没有可回滚的前一状态' };

  const before = snapshot.before;
  const after = snapshot.after;

  if (revision.entityType.startsWith('bible.')) {
    const entity = getBibleEntity(db, revision.entityId);
    if (!entity) return { ok: false, message: '条目已被删除，无法回滚' };

    const name = typeof before.name === 'string' ? before.name : entity.name;
    const payload = (before.payload ?? {}) as Record<string, unknown>;
    updateBibleEntity(db, revision.entityId, { name, payload });
  } else if (revision.entityType === 'outline.chapter') {
    const node = getOutlineNode(db, revision.entityId);
    if (!node) return { ok: false, message: '章节已被删除，无法回滚' };
    updateOutlineNode(db, revision.entityId, { payload: before });
  } else {
    return { ok: false, message: `暂不支持回滚该类型：${revision.entityType}` };
  }

  recordChange(db, {
    projectId: revision.projectId,
    entityType: revision.entityType,
    entityId: revision.entityId,
    source: 'human',
    before: after,
    after: before,
    note: `回滚到 ${revision.id}`,
  });

  return { ok: true, message: '已回滚' };
}
