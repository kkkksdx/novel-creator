import { and, desc, eq } from 'drizzle-orm';
import type { AppDb } from '../client';
import { revisions, type Revision } from '../schema';
import type { revisionSourceValues } from '../schema';

type RevisionSource = (typeof revisionSourceValues)[number];

export type AppendRevisionInput = {
  projectId: string;
  entityType: string;
  entityId: string;
  source: RevisionSource;
  diff: Record<string, unknown>;
};

export function appendRevision(db: AppDb, input: AppendRevisionInput): Revision {
  return db.insert(revisions).values(input).returning().get();
}

export function listRevisions(
  db: AppDb,
  entityType: string,
  entityId: string,
): Revision[] {
  return db
    .select()
    .from(revisions)
    .where(and(eq(revisions.entityType, entityType), eq(revisions.entityId, entityId)))
    .orderBy(desc(revisions.createdAt))
    .all();
}

export function listProjectRevisions(db: AppDb, projectId: string, limit = 100): Revision[] {
  return db
    .select()
    .from(revisions)
    .where(eq(revisions.projectId, projectId))
    .orderBy(desc(revisions.createdAt))
    .limit(limit)
    .all();
}

export function getRevision(db: AppDb, id: string): Revision | undefined {
  return db.select().from(revisions).where(eq(revisions.id, id)).get();
}
