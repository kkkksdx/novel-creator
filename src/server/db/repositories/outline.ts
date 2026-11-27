import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import type { AppDb } from '../client';
import { outlineNodes, type OutlineNode } from '../schema';
import type { outlineLevelValues, outlineStatusValues } from '../schema';

type OutlineLevel = (typeof outlineLevelValues)[number];
type OutlineStatus = (typeof outlineStatusValues)[number];

export type CreateOutlineNodeInput = {
  projectId: string;
  level: OutlineLevel;
  parentId?: string | null;
  sortIndex?: number;
  payload: Record<string, unknown>;
  status?: OutlineStatus;
};

export function listOutlineNodes(db: AppDb, projectId: string, level?: OutlineLevel): OutlineNode[] {
  const where = level
    ? and(eq(outlineNodes.projectId, projectId), eq(outlineNodes.level, level), isNull(outlineNodes.deletedAt))
    : and(eq(outlineNodes.projectId, projectId), isNull(outlineNodes.deletedAt));

  return db
    .select()
    .from(outlineNodes)
    .where(where)
    .orderBy(asc(outlineNodes.sortIndex), asc(outlineNodes.createdAt))
    .all();
}

export function getOutlineNode(db: AppDb, id: string): OutlineNode | undefined {
  return db
    .select()
    .from(outlineNodes)
    .where(sql`${outlineNodes.id} = ${id} and ${outlineNodes.deletedAt} is null`)
    .get();
}

export function createOutlineNode(db: AppDb, input: CreateOutlineNodeInput): OutlineNode {
  return db.insert(outlineNodes).values(input).returning().get();
}

export function updateOutlineNode(
  db: AppDb,
  id: string,
  patch: {
    payload?: Record<string, unknown>;
    status?: OutlineStatus;
    sortIndex?: number;
    parentId?: string | null;
  },
): OutlineNode | undefined {
  return db
    .update(outlineNodes)
    .set({ ...patch, version: sql`${outlineNodes.version} + 1`, updatedAt: new Date() })
    .where(eq(outlineNodes.id, id))
    .returning()
    .get();
}

export function softDeleteOutlineNode(db: AppDb, id: string): void {
  db.update(outlineNodes)
    .set({ deletedAt: new Date(), version: sql`${outlineNodes.version} + 1`, updatedAt: new Date() })
    .where(eq(outlineNodes.id, id))
    .run();
}
