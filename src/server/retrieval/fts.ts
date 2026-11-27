import { sql } from 'drizzle-orm';
import type { AppDb } from '@/server/db/client';

const ensuredDbs = new WeakSet<object>();

/**
 * FTS5 虚拟表用 DDL 创建，drizzle-kit 不生成。
 * 每个 db 实例只建一次（用 WeakSet 记住，测试里每次换新库也不会漏建）。
 * trigram 分词对中文友好，但旧版 SQLite 可能没有，失败就退回默认分词。
 */
export function ensureFts(db: AppDb): void {
  if (ensuredDbs.has(db)) return;

  try {
    db.run(
      sql.raw(
        `CREATE VIRTUAL TABLE IF NOT EXISTS embeddings_fts USING fts5(text, chunk_id UNINDEXED, project_id UNINDEXED, tokenize='trigram')`,
      ),
    );
  } catch {
    db.run(
      sql.raw(
        `CREATE VIRTUAL TABLE IF NOT EXISTS embeddings_fts USING fts5(text, chunk_id UNINDEXED, project_id UNINDEXED)`,
      ),
    );
  }

  ensuredDbs.add(db);
}

export function indexChunk(db: AppDb, projectId: string, chunkId: string, text: string): void {
  ensureFts(db);
  db.run(
    sql`INSERT INTO embeddings_fts (text, chunk_id, project_id) VALUES (${text}, ${chunkId}, ${projectId})`,
  );
}

export function removeChunks(db: AppDb, projectId: string): void {
  ensureFts(db);
  db.run(sql`DELETE FROM embeddings_fts WHERE project_id = ${projectId}`);
}

export function removeChunkIds(db: AppDb, chunkIds: string[]): void {
  if (chunkIds.length === 0) return;
  ensureFts(db);
  for (const id of chunkIds) {
    db.run(sql`DELETE FROM embeddings_fts WHERE chunk_id = ${id}`);
  }
}

export interface KeywordHit {
  chunkId: string;
  rank: number;
}

/** MATCH 查询对特殊字符敏感，统一按短语引起来；trigram 需要至少 3 字 */
export function searchKeyword(
  db: AppDb,
  projectId: string,
  query: string,
  limit = 20,
): KeywordHit[] {
  const trimmed = query.trim();
  if (trimmed.length < 3) return [];

  ensureFts(db);
  const phrase = `"${trimmed.replace(/"/g, '""')}"`;

  try {
    const rows = db.all<{ chunk_id: string; rank: number }>(
      sql`SELECT chunk_id, bm25(embeddings_fts) AS rank
          FROM embeddings_fts
          WHERE embeddings_fts MATCH ${phrase} AND project_id = ${projectId}
          ORDER BY rank
          LIMIT ${limit}`,
    );
    return rows.map((row) => ({ chunkId: row.chunk_id, rank: row.rank }));
  } catch {
    return [];
  }
}
