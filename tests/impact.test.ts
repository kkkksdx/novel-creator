import { beforeEach, describe, expect, it } from 'vitest';
import type { AppDb } from '@/server/db/client';
import { createTestDb } from './helpers/db';
import { createProject } from '@/server/db/repositories/projects';
import { createOutlineNode } from '@/server/db/repositories/outline';
import { storeChunks } from '@/server/retrieval/indexer';
import { analyzeImpact, toImpactHits } from '@/server/retrieval/impact';
import type { SearchHit } from '@/server/retrieval/hybrid';

let db: AppDb;
let projectId: string;

beforeEach(() => {
  db = createTestDb();
  projectId = createProject(db, { title: 'T' }).id;
});

const hit = (refId: string, score: number, refType: SearchHit['refType'] = 'chapter'): SearchHit => ({
  chunkId: `${refId}-${score}`,
  refType,
  refId,
  chunkIndex: 0,
  text: `片段 ${refId}`,
  score,
  via: 'both',
});

describe('影响面映射', () => {
  it('只保留能映射到章节的命中', () => {
    const chapters = [
      { id: 'c1', index: 1, title: '第一章' },
      { id: 'c2', index: 2, title: '第二章' },
    ];
    const hits = toImpactHits([hit('c1', 0.5), hit('b1', 0.9, 'bible'), hit('ghost', 0.7)], chapters);
    expect(hits.map((h) => h.chapterNodeId)).toEqual(['c1']);
  });

  it('同一章多条命中取最高分', () => {
    const chapters = [{ id: 'c1', index: 1, title: '第一章' }];
    const hits = toImpactHits([hit('c1', 0.2), hit('c1', 0.8)], chapters);
    expect(hits).toHaveLength(1);
    expect(hits[0]?.score).toBe(0.8);
  });

  it('结果按章号排序', () => {
    const chapters = [
      { id: 'c2', index: 2, title: '二' },
      { id: 'c1', index: 1, title: '一' },
    ];
    const hits = toImpactHits([hit('c2', 0.5), hit('c1', 0.9)], chapters);
    expect(hits.map((h) => h.chapterIndex)).toEqual([1, 2]);
  });
});

describe('影响面分析', () => {
  it('能定位到写过的章节，并标出未建索引的章节', async () => {
    const chapterA = createOutlineNode(db, {
      projectId,
      level: 'chapter',
      payload: {
        index: 1,
        title: '第一场雨',
        purpose: '巡逻队上门',
        manuscript: { text: '陈默把书藏进地窖。', words: 10 },
      },
    });
    createOutlineNode(db, {
      projectId,
      level: 'chapter',
      payload: {
        index: 2,
        title: '未建索引的一章',
        purpose: '别的',
        manuscript: { text: '这段还没入索引。', words: 8 },
      },
    });

    storeChunks(db, projectId, 'chapter', chapterA.id, [
      {
        refType: 'chapter',
        refId: chapterA.id,
        chunkIndex: 0,
        text: '陈默把书藏进地窖。',
        vector: Float32Array.from([1, 0]),
        model: 'bge',
      },
    ]);

    const report = await analyzeImpact(db, projectId, '陈默 保住书', async () => [
      Float32Array.from([1, 0]),
    ]);

    expect(report.hits).toHaveLength(1);
    expect(report.hits[0]?.chapterIndex).toBe(1);
    expect(report.unindexed).toBe(1);
  });

  it('空查询直接返回空', async () => {
    const report = await analyzeImpact(db, projectId, '   ', async () => []);
    expect(report.hits).toEqual([]);
  });
});
