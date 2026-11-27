import { beforeEach, describe, expect, it } from 'vitest';
import type { AppDb } from '@/server/db/client';
import { createTestDb } from './helpers/db';
import { createProject } from '@/server/db/repositories/projects';
import { listChunks } from '@/server/db/repositories/embeddings';
import { storeChunks } from '@/server/retrieval/indexer';
import { searchKeyword } from '@/server/retrieval/fts';
import { fuse, searchProject, semanticRank } from '@/server/retrieval/hybrid';

let db: AppDb;
let projectId: string;

beforeEach(() => {
  db = createTestDb();
  projectId = createProject(db, { title: 'T' }).id;
});

const vec = (...values: number[]) => Float32Array.from(values);

function seed() {
  storeChunks(db, projectId, 'chapter', 'c1', [
    {
      refType: 'chapter',
      refId: 'c1',
      chunkIndex: 0,
      text: '巡逻队上门征收纸张，陈默把书藏进地窖。',
      vector: vec(1, 0, 0),
      model: 'bge',
    },
    {
      refType: 'chapter',
      refId: 'c1',
      chunkIndex: 1,
      text: '配额令规定所有纸张必须上交。',
      vector: vec(0.9, 0.1, 0),
      model: 'bge',
    },
  ]);
  storeChunks(db, projectId, 'bible', 'b1', [
    {
      refType: 'bible',
      refId: 'b1',
      chunkIndex: 0,
      text: '老周是旧书店的邻居，后来成了债主。',
      vector: vec(0, 1, 0),
      model: 'bge',
    },
  ]);
}

describe('关键词召回', () => {
  it('能命中包含查询词的块', () => {
    seed();
    const hits = searchKeyword(db, projectId, '巡逻队上门');
    expect(hits.length).toBeGreaterThan(0);
  });

  it('太短的查询直接返回空，不抛错', () => {
    seed();
    expect(searchKeyword(db, projectId, '巡')).toEqual([]);
  });

  it('替换后旧关键词不再命中', () => {
    seed();
    storeChunks(db, projectId, 'bible', 'b1', [
      {
        refType: 'bible',
        refId: 'b1',
        chunkIndex: 0,
        text: '完全不同的内容。',
        vector: vec(0, 1, 0),
        model: 'bge',
      },
    ]);
    const hits = searchKeyword(db, projectId, '旧书店的邻居');
    expect(hits).toHaveLength(0);
  });
});

describe('语义召回', () => {
  it('按余弦排序', () => {
    seed();
    const chunks = listChunks(db, projectId);
    const ranked = semanticRank(chunks, vec(1, 0, 0), 5);
    expect(ranked[0]?.score).toBeGreaterThan(ranked.at(-1)!.score);
  });

  it('维度不一致的块被跳过', () => {
    seed();
    const chunks = listChunks(db, projectId);
    expect(semanticRank(chunks, vec(1, 0), 5)).toHaveLength(0);
  });
});

describe('融合', () => {
  it('两路都命中的块排最前', () => {
    seed();
    const chunks = listChunks(db, projectId);
    const target = chunks.find((c) => c.text.includes('巡逻队'))!;

    const hits = searchProject(db, projectId, '巡逻队上门', {
      queryVector: vec(1, 0, 0),
      limit: 5,
    });

    expect(hits[0]?.chunkId).toBe(target.id);
    expect(hits[0]?.via).toBe('both');
  });

  it('没有查询向量时退化为纯关键词', () => {
    seed();
    const hits = searchProject(db, projectId, '配额令规定', { limit: 5 });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => h.via === 'keyword')).toBe(true);
  });

  it('RRF 对两路同块累加分数', () => {
    const merged = fuse([{ chunkId: 'a', rank: 1 }], [{ chunkId: 'a', score: 0.9 }]);
    expect(merged.get('a')?.via).toBe('both');
    expect(merged.get('a')?.score).toBeCloseTo(2 / 61);
  });
});
