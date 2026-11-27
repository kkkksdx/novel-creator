import type { AppDb } from '@/server/db/client';
import { listChunks, type EmbeddingRow } from '@/server/db/repositories/embeddings';
import { fromBlob, cosine } from '@/server/ai/embedding';
import { searchKeyword } from './fts';

export interface SearchHit {
  chunkId: string;
  refType: EmbeddingRow['refType'];
  refId: string;
  chunkIndex: number;
  text: string;
  score: number;
  via: 'keyword' | 'semantic' | 'both';
}

export interface SearchOptions {
  limit?: number;
  /** 注入查询向量；不传则只做关键词召回 */
  queryVector?: Float32Array;
  /** 两路各取多少候选 */
  candidateLimit?: number;
}

const RRF_K = 60;

/**
 * Reciprocal Rank Fusion：不用给两路打权重量纲，排名融合天然抗尺度差异。
 * 同一个 chunk 两路都命中时会累加，自然排到前面。
 */
export function fuse(
  keyword: Array<{ chunkId: string; rank: number }>,
  semantic: Array<{ chunkId: string; score: number }>,
): Map<string, { score: number; via: SearchHit['via'] }> {
  const merged = new Map<string, { score: number; via: SearchHit['via'] }>();

  keyword.forEach((hit, index) => {
    const current = merged.get(hit.chunkId);
    const score = 1 / (RRF_K + index + 1);
    if (current) {
      current.score += score;
      current.via = 'both';
    } else {
      merged.set(hit.chunkId, { score, via: 'keyword' });
    }
  });

  semantic.forEach((hit, index) => {
    const current = merged.get(hit.chunkId);
    const score = 1 / (RRF_K + index + 1);
    if (current) {
      current.score += score;
      current.via = 'both';
    } else {
      merged.set(hit.chunkId, { score, via: 'semantic' });
    }
  });

  return merged;
}

/** 语义召回：项目内暴力余弦，单机数据量下足够（TEC-04） */
export function semanticRank(
  chunks: EmbeddingRow[],
  queryVector: Float32Array,
  limit: number,
): Array<{ chunkId: string; score: number }> {
  return chunks
    .map((chunk) => {
      const vector = fromBlob(chunk.vector as Uint8Array);
      if (vector.length !== queryVector.length) return null;
      return { chunkId: chunk.id, score: cosine(queryVector, vector) };
    })
    .filter((hit): hit is { chunkId: string; score: number } => hit !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export function searchProject(
  db: AppDb,
  projectId: string,
  query: string,
  options: SearchOptions = {},
): SearchHit[] {
  const limit = options.limit ?? 10;
  const candidateLimit = options.candidateLimit ?? 20;

  const chunks = listChunks(db, projectId);
  const byId = new Map(chunks.map((chunk) => [chunk.id, chunk]));

  const keyword = searchKeyword(db, projectId, query, candidateLimit);
  const semantic = options.queryVector
    ? semanticRank(chunks, options.queryVector, candidateLimit)
    : [];

  const fused = fuse(keyword, semantic);

  return [...fused.entries()]
    .map(([chunkId, meta]) => {
      const chunk = byId.get(chunkId);
      if (!chunk) return null;
      return {
        chunkId,
        refType: chunk.refType,
        refId: chunk.refId,
        chunkIndex: chunk.chunkIndex,
        text: chunk.text,
        score: meta.score,
        via: meta.via,
      } satisfies SearchHit;
    })
    .filter((hit): hit is SearchHit => hit !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
