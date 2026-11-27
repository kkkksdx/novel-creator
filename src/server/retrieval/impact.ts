import type { AppDb } from '@/server/db/client';
import { listOutlineNodes } from '@/server/db/repositories/outline';
import { listChunks } from '@/server/db/repositories/embeddings';
import { embedTexts } from '@/server/ai/embedding';
import { searchProject, type SearchHit } from './hybrid';
import type { EmbedFn } from './indexer';

export interface ImpactHit {
  chapterNodeId: string;
  chapterIndex: number;
  title: string;
  snippet: string;
  via: SearchHit['via'];
  score: number;
}

export interface ImpactReport {
  query: string;
  hits: ImpactHit[];
  /** 有正文但没建索引的章节数，用来提示用户先建索引 */
  unindexed: number;
}

function normalize(text: string): string {
  return text.replace(/\s+/g, '');
}

/**
 * 影响面：给定一段设定文本，找出哪些章节与它相关。
 * 只返回能映射到具体章节的命中；bible 自身命中不计入影响面。
 */
export function toImpactHits(
  hits: SearchHit[],
  chapters: Array<{ id: string; index: number; title: string }>,
): ImpactHit[] {
  const byNode = new Map(chapters.map((chapter) => [chapter.id, chapter]));
  const best = new Map<string, ImpactHit>();

  for (const hit of hits) {
    if (hit.refType !== 'chapter') continue;
    const chapter = byNode.get(hit.refId);
    if (!chapter) continue;

    const existing = best.get(chapter.id);
    if (!existing || hit.score > existing.score) {
      best.set(chapter.id, {
        chapterNodeId: chapter.id,
        chapterIndex: chapter.index,
        title: chapter.title,
        snippet: hit.text.slice(0, 80),
        via: hit.via,
        score: hit.score,
      });
    }
  }

  return [...best.values()].sort((a, b) => a.chapterIndex - b.chapterIndex);
}

export async function analyzeImpact(
  db: AppDb,
  projectId: string,
  query: string,
  embed: EmbedFn = embedTexts,
): Promise<ImpactReport> {
  const normalized = query.trim();
  if (!normalized) return { query: '', hits: [], unindexed: 0 };

  const chapters = listOutlineNodes(db, projectId, 'chapter').map((node, i) => {
    const payload = (node.payload ?? {}) as Record<string, unknown>;
    return {
      id: node.id,
      index: typeof payload.index === 'number' ? payload.index : i + 1,
      title: typeof payload.title === 'string' ? payload.title : '未命名章节',
    };
  });

  const [queryVector] = await embed([normalized]);
  const hits = searchProject(db, projectId, normalized, {
    queryVector,
    limit: 30,
    candidateLimit: 40,
  });

  const affected = toImpactHits(hits, chapters);

  // 有正文却没建索引的章节，提示用户先建索引
  const indexed = new Set(listChunks(db, projectId, 'chapter').map((chunk) => chunk.refId));
  const withText = listOutlineNodes(db, projectId, 'chapter').filter((node) => {
    const payload = (node.payload ?? {}) as Record<string, unknown>;
    const manuscript = (payload.manuscript ?? {}) as Record<string, unknown>;
    return typeof manuscript.text === 'string' && manuscript.text.trim().length > 0;
  });

  return {
    query: normalized,
    hits: affected,
    unindexed: withText.filter((node) => !indexed.has(node.id)).length,
  };
}
