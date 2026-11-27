import { beforeEach, describe, expect, it } from 'vitest';
import type { AppDb } from '@/server/db/client';
import { createTestDb } from './helpers/db';
import { createProject } from '@/server/db/repositories/projects';
import { createOutlineNode, getOutlineNode, updateOutlineNode } from '@/server/db/repositories/outline';
import { listRevisions } from '@/server/db/repositories/revisions';
import { sumCostSince } from '@/server/db/repositories/traces';
import { searchKeyword } from '@/server/retrieval/fts';
import { indexChapter } from '@/server/retrieval/indexer';
import { saveManuscript } from '@/server/workflows/manuscript';
import { countWords, normalizeManuscript, readManuscript, regenerateDecision } from '@/lib/manuscript';

let db: AppDb;
let projectId: string;
let chapterId: string;

/** 假 embedding：不加载模型，向量值不影响 FTS 断言 */
const fakeEmbed = async (texts: string[]): Promise<Float32Array[]> =>
  texts.map(() => Float32Array.from({ length: 512 }, () => 1));

const failingEmbed = async (): Promise<Float32Array[]> => {
  throw new Error('模型下载失败');
};

const manuscriptOf = (id: string) =>
  ((getOutlineNode(db, id)!.payload as Record<string, unknown>).manuscript ?? {}) as Record<
    string,
    unknown
  >;

beforeEach(() => {
  db = createTestDb();
  projectId = createProject(db, { title: 'T' }).id;
  chapterId = createOutlineNode(db, {
    projectId,
    level: 'chapter',
    sortIndex: 1,
    payload: {
      index: 1,
      title: '第一场雨',
      purpose: '巡逻队上门征收纸张',
      manuscript: { text: '雨水砸在青石板上。', words: 9, editedBy: 'agent' },
    },
  }).id;
});

describe('正文纯逻辑', () => {
  it('字数不计空白', () => {
    expect(countWords('雨 水砸在\n青石板上。')).toBe(9);
  });

  it('归一化只统一换行并去首尾空行，段落空行保留', () => {
    expect(normalizeManuscript('\r\n\r\n第一段\r\n\r\n第二段\r\n\r\n')).toBe('第一段\n\n第二段');
  });

  it('没有 editedBy 的旧数据算模型写的，不算手改', () => {
    expect(readManuscript({ manuscript: { text: '旧稿' } }).author).toBeNull();
  });

  it('手改且正文非空 → 重生成需要确认', () => {
    expect(regenerateDecision('改过的稿子', true)).toBe('confirm');
  });

  it('模型写的正文重生成不需要确认', () => {
    expect(regenerateDecision('生成的稿子', false)).toBe('run');
  });

  it('手改后正文被清空 → 没有可覆盖的内容，直接生成', () => {
    expect(regenerateDecision('  \n ', true)).toBe('run');
  });
});

describe('人工保存正文', () => {
  it('写回正文并标成 human', async () => {
    const result = await saveManuscript(db, projectId, chapterId, '改过的第一句。', {
      embed: fakeEmbed,
    });

    expect(result.ok).toBe(true);
    expect(result.words).toBe(7);
    const manuscript = manuscriptOf(chapterId);
    expect(manuscript.text).toBe('改过的第一句。');
    expect(manuscript.editedBy).toBe('human');
  });

  it('与生成走同一套版本历史，来源记人工，可回滚', async () => {
    await saveManuscript(db, projectId, chapterId, '改过的第一句。', { embed: fakeEmbed });

    const revisions = listRevisions(db, 'outline.chapter', chapterId);
    expect(revisions).toHaveLength(1);
    expect(revisions[0]!.source).toBe('human');

    const diff = revisions[0]!.diff as { before: Record<string, unknown>; after: Record<string, unknown> };
    const beforeText = (diff.before.manuscript as Record<string, unknown>).text;
    expect(beforeText).toBe('雨水砸在青石板上。');
    expect((diff.after.manuscript as Record<string, unknown>).text).toBe('改过的第一句。');
  });

  it('保存后重建索引：新句子能命中原句不再命中', async () => {
    await indexChapter(db, projectId, chapterId, '第一场雨\n\n雨水砸在青石板上。', fakeEmbed);
    expect(searchKeyword(db, projectId, '雨水砸在青石板上').length).toBeGreaterThan(0);

    await saveManuscript(db, projectId, chapterId, '陈默把书藏进地窖，地窖里有霉味。', {
      embed: fakeEmbed,
    });

    expect(searchKeyword(db, projectId, '地窖里有霉味').length).toBeGreaterThan(0);
    expect(searchKeyword(db, projectId, '雨水砸在青石板')).toHaveLength(0);
  });

  it('索引重建失败也照样保存，不回滚稿子', async () => {
    const result = await saveManuscript(db, projectId, chapterId, '改过的第一句。', {
      embed: failingEmbed,
    });

    expect(result.ok).toBe(true);
    expect(result.indexed).toBe(false);
    expect(result.message).toContain('索引重建失败');
    expect(manuscriptOf(chapterId).text).toBe('改过的第一句。');
  });

  it('锁定章节拒绝保存，正文不变', async () => {
    updateOutlineNode(db, chapterId, { status: 'locked' });

    const result = await saveManuscript(db, projectId, chapterId, '改过的第一句。', {
      embed: fakeEmbed,
    });

    expect(result.ok).toBe(false);
    expect(result.message).toContain('已锁定');
    expect(manuscriptOf(chapterId).text).toBe('雨水砸在青石板上。');
  });

  it('不属于本项目的章节拒绝保存', async () => {
    const other = createProject(db, { title: 'Other' }).id;
    const result = await saveManuscript(db, other, chapterId, '改过的第一句。', {
      embed: fakeEmbed,
    });

    expect(result.ok).toBe(false);
    expect(result.message).toBe('章节不存在');
  });

  it('手改不花模型的钱，不产生调用记录', async () => {
    await saveManuscript(db, projectId, chapterId, '改过的第一句。', { embed: fakeEmbed });
    expect(sumCostSince(db, projectId, new Date(0))).toEqual({ costMicros: 0, calls: 0 });
  });
});
