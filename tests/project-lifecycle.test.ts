import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { AppDb } from '@/server/db/client';
import { bibleEntities, outlineNodes } from '@/server/db/schema';
import { createTestDb } from './helpers/db';
import {
  createProject,
  getProject,
  getProjectAnyState,
  listDeletedProjects,
  listProjects,
} from '@/server/db/repositories/projects';
import { createOutlineNode } from '@/server/db/repositories/outline';
import { createBibleEntity } from '@/server/db/repositories/bible';
import { listProjectRevisions } from '@/server/db/repositories/revisions';
import { searchKeyword } from '@/server/retrieval/fts';
import { storeChunks } from '@/server/retrieval/indexer';
import {
  deleteProject,
  projectImpact,
  purgeProject,
  restoreProject,
  writeProjectBackup,
} from '@/server/projects/lifecycle';

let db: AppDb;
let projectId: string;
let backups: string;

function seed(db: AppDb, title = '末世守书人'): string {
  const project = createProject(db, { title, profile: 'webnovel', genre: '末世' });

  createOutlineNode(db, {
    projectId: project.id,
    level: 'premise',
    payload: { logline: '守书的人最后要放弃书', theme: '守住' },
  });

  createOutlineNode(db, {
    projectId: project.id,
    level: 'chapter',
    sortIndex: 1,
    payload: {
      index: 1,
      title: '第一场雨',
      purpose: '巡逻队上门征收纸张',
      manuscript: { text: '雨水砸在青石板上。', words: 9 },
    },
  });

  createBibleEntity(db, {
    projectId: project.id,
    kind: 'character',
    name: '陈默',
    payload: { want: '保住书' },
  });

  return project.id;
}

beforeEach(() => {
  db = createTestDb();
  backups = mkdtempSync(join(tmpdir(), 'novel-backup-'));
  projectId = seed(db);
});

afterEach(() => {
  rmSync(backups, { recursive: true, force: true });
});

describe('删除影响面', () => {
  it('数出章节、字数、设定与历史条数', () => {
    const impact = projectImpact(db, projectId);
    expect(impact.chapters).toBe(1);
    expect(impact.words).toBe(9);
    expect(impact.bibleEntries).toBe(1);
    expect(impact.revisions).toBe(0);
  });
});

describe('备份', () => {
  it('导出整本 Markdown，含章节与正文', () => {
    const backup = writeProjectBackup(db, projectId, { dir: backups });

    const content = readFileSync(backup.path, 'utf8');
    expect(content).toContain('# 末世守书人');
    expect(content).toContain('第一场雨');
    expect(content).toContain('雨水砸在青石板上。');
    expect(backup.bytes).toBeGreaterThan(0);
  });

  it('文件名带时间戳，同名项目不会互相覆盖', () => {
    const first = writeProjectBackup(db, projectId, { dir: backups, now: new Date(2026, 11, 4, 10, 0, 0) });
    const second = writeProjectBackup(db, projectId, { dir: backups, now: new Date(2026, 11, 4, 10, 0, 1) });
    expect(first.path).not.toBe(second.path);
    expect(first.path).toContain('20261204-100000');
  });

  it('项目不存在时报错，交给调用方终止删除', () => {
    expect(() => writeProjectBackup(db, 'nope', { dir: backups })).toThrow();
  });
});

describe('删除项目', () => {
  it('书名一致才删，删完从列表消失并进回收站', () => {
    const result = deleteProject(db, projectId, { expectedTitle: '末世守书人', backupDir: backups });

    expect(result.ok).toBe(true);
    expect(result.backupPath).toBeTruthy();
    expect(listProjects(db).map((item) => item.id)).not.toContain(projectId);
    expect(listDeletedProjects(db).map((item) => item.id)).toContain(projectId);
    expect(getProject(db, projectId)).toBeUndefined();
  });

  it('书名不一致时拒绝，项目还在', () => {
    const result = deleteProject(db, projectId, { expectedTitle: '末世守书', backupDir: backups });

    expect(result.ok).toBe(false);
    expect(result.message).toContain('书名不一致');
    expect(listProjects(db).map((item) => item.id)).toContain(projectId);
  });

  it('书名前后空格不影响判定', () => {
    const result = deleteProject(db, projectId, { expectedTitle: '  末世守书人  ', backupDir: backups });
    expect(result.ok).toBe(true);
  });

  it('备份失败就不删（DAT-07）', () => {
    const unwritable = join(backups, 'nested', '\u0000bad');
    const result = deleteProject(db, projectId, { expectedTitle: '末世守书人', backupDir: unwritable });

    expect(result.ok).toBe(false);
    expect(result.message).toContain('备份失败');
    expect(listProjects(db).map((item) => item.id)).toContain(projectId);
    expect(getProject(db, projectId)).toBeTruthy();
  });

  it('删除动作在版本历史里留痕，来源是 human', () => {
    deleteProject(db, projectId, { expectedTitle: '末世守书人', backupDir: backups });

    const revision = listProjectRevisions(db, projectId).find(
      (item) => (item.diff as { note?: string }).note === '删除项目',
    );
    expect(revision).toBeTruthy();
    expect(revision!.source).toBe('human');
  });

  it('删不存在的项目直接拒绝', () => {
    const result = deleteProject(db, 'missing', { expectedTitle: '随便', backupDir: backups });
    expect(result.ok).toBe(false);
    expect(result.message).toContain('项目不存在');
  });
});

describe('恢复项目', () => {
  it('恢复后回到列表，子记录一条不少', () => {
    deleteProject(db, projectId, { expectedTitle: '末世守书人', backupDir: backups });
    const result = restoreProject(db, projectId);

    expect(result.ok).toBe(true);
    expect(listProjects(db).map((item) => item.id)).toContain(projectId);
    expect(listDeletedProjects(db)).toHaveLength(0);
    expect(projectImpact(db, projectId).chapters).toBe(1);
  });

  it('不在回收站里的项目不能恢复', () => {
    const result = restoreProject(db, projectId);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('回收站');
  });
});

describe('彻底删除', () => {
  it('没先删除的项目不许直接彻底删除', () => {
    const result = purgeProject(db, projectId, { expectedTitle: '末世守书人', backupDir: backups });
    expect(result.ok).toBe(false);
    expect(result.message).toContain('还在使用中');
    expect(getProject(db, projectId)).toBeTruthy();
  });

  it('书名不一致就拒绝，数据原封不动', () => {
    deleteProject(db, projectId, { expectedTitle: '末世守书人', backupDir: backups });
    const result = purgeProject(db, projectId, { expectedTitle: '末世守书', backupDir: backups });

    expect(result.ok).toBe(false);
    expect(result.message).toContain('书名不一致');
    expect(listDeletedProjects(db).map((item) => item.id)).toContain(projectId);
  });

  it('书名正确则物理清空：项目与所有子记录都不在了', () => {
    deleteProject(db, projectId, { expectedTitle: '末世守书人', backupDir: backups });
    const result = purgeProject(db, projectId, { expectedTitle: '末世守书人', backupDir: backups });

    expect(result.ok).toBe(true);
    expect(getProjectAnyState(db, projectId)).toBeUndefined();
    expect(listDeletedProjects(db)).toHaveLength(0);
    expect(listProjectRevisions(db, projectId)).toHaveLength(0);
    expect(db.select().from(outlineNodes).where(eq(outlineNodes.projectId, projectId)).all()).toHaveLength(0);
    expect(db.select().from(bibleEntities).where(eq(bibleEntities.projectId, projectId)).all()).toHaveLength(0);
  });

  it('彻底删除前仍会留一份备份，内容完整', () => {
    deleteProject(db, projectId, { expectedTitle: '末世守书人', backupDir: backups });
    const result = purgeProject(db, projectId, {
      expectedTitle: '末世守书人',
      backupDir: backups,
      now: new Date(2026, 11, 5, 9, 0, 0),
    });

    expect(result.backupPath).toBeTruthy();
    expect(result.backupPath).toContain('20261205-090000');
    const content = readFileSync(result.backupPath!, 'utf8');
    expect(content).toContain('雨水砸在青石板上。');
  });

  it('备份失败就不删', () => {
    deleteProject(db, projectId, { expectedTitle: '末世守书人', backupDir: backups });
    const result = purgeProject(db, projectId, {
      expectedTitle: '末世守书人',
      backupDir: join(backups, 'nested', '\u0000bad'),
    });

    expect(result.ok).toBe(false);
    expect(result.message).toContain('备份失败');
    expect(getProjectAnyState(db, projectId)).toBeTruthy();
  });

  it('彻底删除后检索索引也清干净了', () => {
    storeChunks(db, projectId, 'chapter', 'c1', [
      {
        refType: 'chapter',
        refId: 'c1',
        chunkIndex: 0,
        text: '雨水砸在青石板上的段落',
        vector: Float32Array.from({ length: 8 }, () => 1),
        model: 'fake',
      },
    ]);
    expect(searchKeyword(db, projectId, '雨水砸在青石板').length).toBeGreaterThan(0);

    deleteProject(db, projectId, { expectedTitle: '末世守书人', backupDir: backups });
    purgeProject(db, projectId, { expectedTitle: '末世守书人', backupDir: backups });

    expect(searchKeyword(db, projectId, '雨水砸在青石板')).toHaveLength(0);
  });
});
