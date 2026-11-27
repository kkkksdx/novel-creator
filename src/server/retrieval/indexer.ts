import type { AppDb } from '@/server/db/client';
import { listOutlineNodes } from '@/server/db/repositories/outline';
import {
  listChunkIds,
  replaceChunks,
  type ChunkInput,
} from '@/server/db/repositories/embeddings';
import { chunkText, embedTexts, EMBEDDING_MODEL } from '@/server/ai/embedding';
import { indexChunk, removeChunkIds } from './fts';

export type EmbedFn = (texts: string[]) => Promise<Float32Array[]>;

export interface IndexResult {
  chapterNodeId: string;
  chunks: number;
}

/**
 * 统一写入口：向量入表 + FTS 同步。
 * 分两种存储，必须一起更新，否则关键词与语义两路会不一致。
 */
export function storeChunks(
  db: AppDb,
  projectId: string,
  refType: ChunkInput['refType'],
  refId: string,
  chunks: ChunkInput[],
): void {
  const stale = listChunkIds(db, projectId, refType, refId);
  const rows = replaceChunks(db, projectId, refType, refId, chunks);
  removeChunkIds(db, stale);
  rows.forEach((row) => indexChunk(db, projectId, row.id, row.text));
}

/** 把一章的可检索文本（标题 + 目的 + 正文）切块入索引 */
export async function indexChapter(
  db: AppDb,
  projectId: string,
  chapterNodeId: string,
  text: string,
  embed: EmbedFn = embedTexts,
): Promise<IndexResult> {
  const chunks = chunkText(text);
  if (chunks.length === 0) {
    storeChunks(db, projectId, 'chapter', chapterNodeId, []);
    return { chapterNodeId, chunks: 0 };
  }

  const vectors = await embed(chunks);
  storeChunks(
    db,
    projectId,
    'chapter',
    chapterNodeId,
    chunks.map((chunk, index) => ({
      refType: 'chapter' as const,
      refId: chapterNodeId,
      chunkIndex: index,
      text: chunk,
      vector: vectors[index]!,
      model: EMBEDDING_MODEL,
    })),
  );

  return { chapterNodeId, chunks: chunks.length };
}

/** 只为已写正文的章节建索引；没有正文的章节跳过 */
export async function indexAllChapters(
  db: AppDb,
  projectId: string,
  embed: EmbedFn = embedTexts,
): Promise<IndexResult[]> {
  const results: IndexResult[] = [];

  for (const node of listOutlineNodes(db, projectId, 'chapter')) {
    const payload = (node.payload ?? {}) as Record<string, unknown>;
    const manuscript = (payload.manuscript ?? {}) as Record<string, unknown>;
    const body = typeof manuscript.text === 'string' ? manuscript.text : '';
    if (!body.trim()) continue;

    const title = typeof payload.title === 'string' ? payload.title : '';
    const purpose = typeof payload.purpose === 'string' ? payload.purpose : '';
    const text = [title, purpose, body].filter(Boolean).join('\n\n');

    results.push(await indexChapter(db, projectId, node.id, text, embed));
  }

  return results;
}
