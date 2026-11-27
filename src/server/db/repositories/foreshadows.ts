import { and, eq, isNull } from 'drizzle-orm';
import type { AppDb } from '../client';
import { foreshadows, type Foreshadow } from '../schema';

export type CreateForeshadowInput = {
  projectId: string;
  name: string;
  setupNodeId: string;
  payoffNodeId?: string | null;
  note?: string;
};

export function listForeshadows(db: AppDb, projectId: string): Foreshadow[] {
  return db
    .select()
    .from(foreshadows)
    .where(and(eq(foreshadows.projectId, projectId), isNull(foreshadows.deletedAt)))
    .all();
}

export function createForeshadow(db: AppDb, input: CreateForeshadowInput): Foreshadow {
  return db.insert(foreshadows).values(input).returning().get();
}
