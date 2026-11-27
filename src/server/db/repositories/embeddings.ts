import { and, eq, isNull } from 'drizzle-orm';
import type { AppDb } from '../client';
import { embeddings } from '../schema';

export type EmbeddingRow = typeof embeddings.$inferSelect;

export interface ChunkInput {
  refType: 'chapter' | 'bible' | 'draft';
  refId: string;
  chunkIndex: number;
  text: string;
  vector: Float32Array;
  model: string;
}

export function listChunkIds(
  db: AppDb,
  projectId: string,
  refType: ChunkInput['refType'],
  refId: string,
): string[] {
  return db
    .select({ id: embeddings.id })
    .from(embeddings)
    .where(
      and(
        eq(embeddings.projectId, projectId),
        eq(embeddings.refType, refType),
        eq(embeddings.refId, refId),
        isNull(embeddings.deletedAt),
      ),
    )
    .all()
    .map((row) => row.id);
}

/**
 * 纯存储：只负责写向量，不碰检索层（分层：retrieval → repositories，不能反过来）。
 * FTS 索引由 retrieval 侧负责同步。
 */
export function replaceChunks(
  db: AppDb,
  projectId: string,
  refType: ChunkInput['refType'],
  refId: string,
  chunks: ChunkInput[],
): EmbeddingRow[] {
  db.update(embeddings)
    .set({ deletedAt: new Date() })
    .where(
      and(
        eq(embeddings.projectId, projectId),
        eq(embeddings.refType, refType),
        eq(embeddings.refId, refId),
        isNull(embeddings.deletedAt),
      ),
    )
    .run();

  if (chunks.length === 0) return [];

  return chunks.map((chunk) =>
    db
      .insert(embeddings)
      .values({
        projectId,
        refType: chunk.refType,
        refId: chunk.refId,
        chunkIndex: chunk.chunkIndex,
        text: chunk.text,
        vector: Buffer.from(chunk.vector.buffer, chunk.vector.byteOffset, chunk.vector.byteLength),
        dims: chunk.vector.length,
        model: chunk.model,
      })
      .returning()
      .get(),
  );
}

export function listChunks(
  db: AppDb,
  projectId: string,
  refType?: ChunkInput['refType'],
): EmbeddingRow[] {
  const where = refType
    ? and(
        eq(embeddings.projectId, projectId),
        eq(embeddings.refType, refType),
        isNull(embeddings.deletedAt),
      )
    : and(eq(embeddings.projectId, projectId), isNull(embeddings.deletedAt));

  return db.select().from(embeddings).where(where).all();
}
