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

/** 指定时间之后的花费（微元）与调用次数，用于「今日花费」挂件 */
export function sumCostSince(
  db: AppDb,
  projectId: string,
  since: Date,
): { costMicros: number; calls: number } {
  const rows = db
    .select({ costMicros: runTraces.costMicros, createdAt: runTraces.createdAt })
    .from(runTraces)
    .where(eq(runTraces.projectId, projectId))
    .all();

  const threshold = since.getTime();
  let costMicros = 0;
  let calls = 0;
  for (const row of rows) {
    if (new Date(row.createdAt).getTime() >= threshold) {
      costMicros += row.costMicros;
      calls += 1;
    }
  }
  return { costMicros, calls };
}

/** 全项目范围的今日花费，供首页挂件使用 */
export function sumCostSinceAll(db: AppDb, since: Date): { costMicros: number; calls: number } {
  const rows = db
    .select({ costMicros: runTraces.costMicros, createdAt: runTraces.createdAt })
    .from(runTraces)
    .all();

  const threshold = since.getTime();
  let costMicros = 0;
  let calls = 0;
  for (const row of rows) {
    if (new Date(row.createdAt).getTime() >= threshold) {
      costMicros += row.costMicros;
      calls += 1;
    }
  }
  return { costMicros, calls };
}

export interface RoleBreakdown {
  role: string;
  calls: number;
  costMicros: number;
  tokensIn: number;
  tokensOut: number;
}

export interface TraceSummary {
  calls: number;
  failures: number;
  costMicros: number;
  tokensIn: number;
  tokensOut: number;
  byRole: RoleBreakdown[];
}

export function summarizeTraces(db: AppDb, projectId: string): TraceSummary {
  const rows = db.select().from(runTraces).where(eq(runTraces.projectId, projectId)).all();

  const byRole = new Map<string, RoleBreakdown>();
  let costMicros = 0;
  let tokensIn = 0;
  let tokensOut = 0;
  let failures = 0;

  for (const row of rows) {
    costMicros += row.costMicros;
    tokensIn += row.tokensIn;
    tokensOut += row.tokensOut;
    if (!row.ok) failures += 1;

    const current = byRole.get(row.role) ?? {
      role: row.role,
      calls: 0,
      costMicros: 0,
      tokensIn: 0,
      tokensOut: 0,
    };
    current.calls += 1;
    current.costMicros += row.costMicros;
    current.tokensIn += row.tokensIn;
    current.tokensOut += row.tokensOut;
    byRole.set(row.role, current);
  }

  return {
    calls: rows.length,
    failures,
    costMicros,
    tokensIn,
    tokensOut,
    byRole: [...byRole.values()].sort((a, b) => b.costMicros - a.costMicros),
  };
}
