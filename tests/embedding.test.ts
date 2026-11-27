import { beforeEach, describe, expect, it } from 'vitest';
import type { AppDb } from '@/server/db/client';
import { createTestDb } from './helpers/db';
import { createProject } from '@/server/db/repositories/projects';
import { listChunks, replaceChunks } from '@/server/db/repositories/embeddings';
import { chunkText, cosine, fromBlob, toBlob } from '@/server/ai/embedding';

let db: AppDb;

beforeEach(() => {
  db = createTestDb();
});

describe('向量工具', () => {
  it('归一化向量余弦为点积', () => {
    const a = new Float32Array([1, 0, 0]);
    const b = new Float32Array([1, 0, 0]);
    expect(cosine(a, b)).toBeCloseTo(1);
    expect(cosine(a, new Float32Array([0, 1, 0]))).toBeCloseTo(0);
  });

  it('维度不一致直接报错', () => {
    expect(() => cosine(new Float32Array([1]), new Float32Array([1, 2]))).toThrow('维度不一致');
  });

  it('BLOB 往返不丢精度', () => {
    const original = new Float32Array([0.1, -0.25, 0.3333, 1]);
    const restored = fromBlob(toBlob(original));
    expect(Array.from(restored)).toEqual(Array.from(original));
  });
});

describe('文本切块', () => {
  it('短文本不切', () => {
    expect(chunkText('很短的一段')).toEqual(['很短的一段']);
  });

  it('空文本返回空数组', () => {
    expect(chunkText('   ')).toEqual([]);
  });

  it('长文本按段落切开，每块不超过上限太多', () => {
    const paragraph = '他把书塞进怀里，雨还在下。'.repeat(20);
    const chunks = chunkText(`${paragraph}\n\n${paragraph}`, 200, 20);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThan(400);
    }
  });

  it('超长单段按句子切', () => {
    const sentence = '雨水砸在青石板上。';
    const text = sentence.repeat(60);
    const chunks = chunkText(text, 200, 20);
    expect(chunks.length).toBeGreaterThan(1);
  });
});

describe('向量存储', () => {
  it('写入后可读回，替换时旧的软删', () => {
    const project = createProject(db, { title: 'T' });
    const vector = new Float32Array([0.1, 0.2, 0.3]);

    replaceChunks(db, project.id, 'chapter', 'node-1', [
      { refType: 'chapter', refId: 'node-1', chunkIndex: 0, text: '第一块', vector, model: 'bge' },
      { refType: 'chapter', refId: 'node-1', chunkIndex: 1, text: '第二块', vector, model: 'bge' },
    ]);
    expect(listChunks(db, project.id)).toHaveLength(2);

    replaceChunks(db, project.id, 'chapter', 'node-1', [
      { refType: 'chapter', refId: 'node-1', chunkIndex: 0, text: '新块', vector, model: 'bge' },
    ]);
    const chunks = listChunks(db, project.id);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]?.text).toBe('新块');
    expect(chunks[0]?.dims).toBe(3);
  });

  it('按 refType 过滤', () => {
    const project = createProject(db, { title: 'T' });
    const vector = new Float32Array([1, 0]);
    replaceChunks(db, project.id, 'chapter', 'c1', [
      { refType: 'chapter', refId: 'c1', chunkIndex: 0, text: 'a', vector, model: 'bge' },
    ]);
    replaceChunks(db, project.id, 'bible', 'b1', [
      { refType: 'bible', refId: 'b1', chunkIndex: 0, text: 'b', vector, model: 'bge' },
    ]);

    expect(listChunks(db, project.id, 'bible')).toHaveLength(1);
    expect(listChunks(db, project.id)).toHaveLength(2);
  });
});
