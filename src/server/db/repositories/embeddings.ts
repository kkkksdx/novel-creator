import { and, eq, isNull } from 'drizzle-orm';
import type { AppDb } from '../client';
import { embeddings } from '../schema';
import { indexChunk, removeChunkIds } from '@/server/retrieval/fts';

export type EmbeddingRow = typeof embeddings.$inferSelect;

export interface ChunkInput {
  refType: 'chapter' | 'bible' | 'draft';
  refId: string;
  chunkIndex: number;
  text: string;
  vector: Float32Array;
  model: string;
}

/** 同一 refType + refId 的旧向量软删后重写，保证不重复也不丢历史 */
export function replaceChunks(
  db: AppDb,
  projectId: string,
  refType: ChunkInput['refType'],
  refId: string,
  chunks: ChunkInput[],
): EmbeddingRow[] {
  const stale = db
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
    .all();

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

  removeChunkIds(
    db,
    stale.map((row) => row.id),
  );

  if (chunks.length === 0) return [];

  return chunks.map((chunk) => {
    const row = db
      .insert(embeddings)
      .values({
        projectId,
        refType: chunk.refType,
        refId: chunk.refId,
        chunkIndex: chunk.chunkIndex,
        text: chunk.text,
        vector: Buffer.from(
          chunk.vector.buffer,
          chunk.vector.byteOffset,
          chunk.vector.byteLength,
        ),
        dims: chunk.vector.length,
        model: chunk.model,
      })
      .returning()
      .get();

    indexChunk(db, projectId, row.id, chunk.text);
    return row;
  });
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
