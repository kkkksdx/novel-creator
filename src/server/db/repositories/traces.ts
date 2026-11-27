import { desc, eq, sql } from 'drizzle-orm';
import type { AppDb } from '../client';
import { runTraces } from '../schema';

export type AppendTraceInput = {
  projectId?: string | null;
  role: string;
  model: string;
  inputHash: string;
  inputSnapshot?: string | null;
  outputRef?: string | null;
  tokensIn?: number;
  tokensOut?: number;
  costMicros?: number;
  durationMs?: number;
  ok?: boolean;
  failedRules?: string[];
  error?: string | null;
};

export function appendTrace(db: AppDb, input: AppendTraceInput) {
  return db.insert(runTraces).values(input).returning().get();
}

export function listTraces(db: AppDb, projectId: string, limit = 50) {
  return db
    .select()
    .from(runTraces)
    .where(eq(runTraces.projectId, projectId))
    .orderBy(desc(runTraces.createdAt))
    .limit(limit)
    .all();
}

/** 累计花费（微元），用于成本面板与预算闸门 */
export function sumCostMicros(db: AppDb, projectId: string): number {
  const row = db
    .select({ total: sql<number>`coalesce(sum(${runTraces.costMicros}), 0)` })
    .from(runTraces)
    .where(eq(runTraces.projectId, projectId))
    .get();
  return Number(row?.total ?? 0);
}
