import { and, asc, eq, isNull } from 'drizzle-orm';
import type { AppDb } from '../client';
import { outlineNodes, type OutlineNode } from '../schema';
import type { Beat } from '@/domain/schema';

export function listBeats(db: AppDb, chapterNodeId: string): OutlineNode[] {
  return db
    .select()
    .from(outlineNodes)
    .where(
      and(
        eq(outlineNodes.parentId, chapterNodeId),
        eq(outlineNodes.level, 'beat'),
        isNull(outlineNodes.deletedAt),
      ),
    )
    .orderBy(asc(outlineNodes.sortIndex))
    .all();
}

export function softDeleteBeatsOfChapter(db: AppDb, chapterNodeId: string): void {
  db.update(outlineNodes)
    .set({ deletedAt: new Date() })
    .where(
      and(
        eq(outlineNodes.parentId, chapterNodeId),
        eq(outlineNodes.level, 'beat'),
        isNull(outlineNodes.deletedAt),
      ),
    )
    .run();
}

/** 整章节拍替换：旧的软删，新的写入，历史仍可追溯 */
export function replaceBeats(
  db: AppDb,
  projectId: string,
  chapterNodeId: string,
  beats: Beat[],
): OutlineNode[] {
  softDeleteBeatsOfChapter(db, chapterNodeId);

  return beats.map((beat, index) =>
    db
      .insert(outlineNodes)
      .values({
        projectId,
        level: 'beat',
        parentId: chapterNodeId,
        sortIndex: index,
        payload: beat as unknown as Record<string, unknown>,
      })
      .returning()
      .get(),
  );
}

export function toBeat(node: OutlineNode): Beat | null {
  const payload = (node.payload ?? {}) as Record<string, unknown>;
  const kind = payload.kind;
  if (kind !== 'scene' && kind !== 'sequel') return null;
  const str = (key: string) => (typeof payload[key] === 'string' ? (payload[key] as string) : '');
  return {
    chapterIndex: typeof payload.chapterIndex === 'number' ? payload.chapterIndex : 0,
    kind,
    goal: str('goal'),
    conflict: str('conflict'),
    outcome: str('outcome'),
    infoGain: str('infoGain'),
  };
}
