import { and, eq, isNull, sql } from 'drizzle-orm';
import type { AppDb } from '../client';
import { bibleEntities, type BibleEntity } from '../schema';
import type { bibleKindValues } from '../schema';

type BibleKind = (typeof bibleKindValues)[number];

export type CreateBibleEntityInput = {
  projectId: string;
  kind: BibleKind;
  name: string;
  payload?: Record<string, unknown>;
};

export function listBibleEntities(db: AppDb, projectId: string, kind?: BibleKind): BibleEntity[] {
  const where = kind
    ? and(eq(bibleEntities.projectId, projectId), eq(bibleEntities.kind, kind), isNull(bibleEntities.deletedAt))
    : and(eq(bibleEntities.projectId, projectId), isNull(bibleEntities.deletedAt));

  return db.select().from(bibleEntities).where(where).orderBy(bibleEntities.name).all();
}

export function getBibleEntity(db: AppDb, id: string): BibleEntity | undefined {
  return db
    .select()
    .from(bibleEntities)
    .where(sql`${bibleEntities.id} = ${id} and ${bibleEntities.deletedAt} is null`)
    .get();
}

export function createBibleEntity(db: AppDb, input: CreateBibleEntityInput): BibleEntity {
  return db.insert(bibleEntities).values(input).returning().get();
}

export function updateBibleEntity(
  db: AppDb,
  id: string,
  patch: { name?: string; payload?: Record<string, unknown> },
): BibleEntity | undefined {
  return db
    .update(bibleEntities)
    .set({
      ...patch,
      version: sql`${bibleEntities.version} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(bibleEntities.id, id))
    .returning()
    .get();
}

export function softDeleteBibleEntity(db: AppDb, id: string): void {
  db.update(bibleEntities)
    .set({ deletedAt: new Date(), version: sql`${bibleEntities.version} + 1`, updatedAt: new Date() })
    .where(eq(bibleEntities.id, id))
    .run();
}
