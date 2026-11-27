import { and, eq, isNull } from 'drizzle-orm';
import type { AppDb } from '../client';
import { stateLedgers } from '../schema';
import { StateLedgerDraft, type StateLedgerDraft as Ledger } from '@/domain/state';

export type StateLedgerRow = typeof stateLedgers.$inferSelect;

export function getLedger(db: AppDb, chapterNodeId: string): StateLedgerRow | undefined {
  return db
    .select()
    .from(stateLedgers)
    .where(and(eq(stateLedgers.chapterNodeId, chapterNodeId), isNull(stateLedgers.deletedAt)))
    .get();
}

/** 用最新一版替换旧状态；解析失败返回 null，不覆盖已有数据 */
export function replaceLedger(
  db: AppDb,
  projectId: string,
  chapterNodeId: string,
  ledger: Ledger,
): StateLedgerRow | null {
  const parsed = StateLedgerDraft.safeParse(ledger);
  if (!parsed.success) return null;

  db.update(stateLedgers)
    .set({ deletedAt: new Date() })
    .where(and(eq(stateLedgers.chapterNodeId, chapterNodeId), isNull(stateLedgers.deletedAt)))
    .run();

  return db
    .insert(stateLedgers)
    .values({
      projectId,
      chapterNodeId,
      payload: parsed.data as unknown as Record<string, unknown>,
    })
    .returning()
    .get();
}

export function readLedger(row: StateLedgerRow | undefined): Ledger | null {
  if (!row) return null;
  const parsed = StateLedgerDraft.safeParse(row.payload);
  return parsed.success ? parsed.data : null;
}
