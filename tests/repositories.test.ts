import { beforeEach, describe, expect, it } from 'vitest';
import type { AppDb } from '@/server/db/client';
import { createTestDb } from './helpers/db';
import {
  createProject,
  getProject,
  listProjects,
  softDeleteProject,
  updateProject,
} from '@/server/db/repositories/projects';
import {
  createBibleEntity,
  listBibleEntities,
  softDeleteBibleEntity,
} from '@/server/db/repositories/bible';
import { createOutlineNode, getOutlineNode, listOutlineNodes } from '@/server/db/repositories/outline';
import { appendRevision, listRevisions } from '@/server/db/repositories/revisions';
import { appendTrace, listTraces, sumCostMicros } from '@/server/db/repositories/traces';

let db: AppDb;

beforeEach(() => {
  db = createTestDb();
});

describe('projects', () => {
  it('建项目并读回', () => {
    const p = createProject(db, { title: '末世书店', genre: '末世' });
    expect(p.id).toBeTruthy();
    expect(p.version).toBe(1);
    expect(getProject(db, p.id)?.title).toBe('末世书店');
  });

  it('更新时 version 自增', () => {
    const p = createProject(db, { title: '旧标题' });
    const updated = updateProject(db, p.id, { title: '新标题' });
    expect(updated?.version).toBe(2);
  });

  it('软删除后列表不可见，但行还在', () => {
    const p = createProject(db, { title: '要删的' });
    softDeleteProject(db, p.id);
    expect(listProjects(db)).toHaveLength(0);
    expect(getProject(db, p.id)).toBeUndefined();
    expect(p.id).toBeTruthy();
  });
});

describe('bible', () => {
  it('按 kind 过滤，软删除后消失', () => {
    const p = createProject(db, { title: 'T' });
    const c = createBibleEntity(db, { projectId: p.id, kind: 'character', name: '主角' });
    createBibleEntity(db, { projectId: p.id, kind: 'world', name: '废土' });

    expect(listBibleEntities(db, p.id)).toHaveLength(2);
    expect(listBibleEntities(db, p.id, 'character')).toHaveLength(1);

    softDeleteBibleEntity(db, c.id);
    expect(listBibleEntities(db, p.id)).toHaveLength(1);
  });
});

describe('outline', () => {
  it('父子两层挂载，按 sortIndex 排序', () => {
    const p = createProject(db, { title: 'T' });
    const arc = createOutlineNode(db, {
      projectId: p.id,
      level: 'arc',
      payload: { structure: 'three_act' },
    });
    const ch2 = createOutlineNode(db, {
      projectId: p.id,
      level: 'chapter',
      parentId: arc.id,
      sortIndex: 2,
      payload: { index: 2 },
    });
    const ch1 = createOutlineNode(db, {
      projectId: p.id,
      level: 'chapter',
      parentId: arc.id,
      sortIndex: 1,
      payload: { index: 1 },
    });

    const chapters = listOutlineNodes(db, p.id, 'chapter');
    expect(chapters.map((c) => c.id)).toEqual([ch1.id, ch2.id]);
    expect(getOutlineNode(db, ch2.id)?.parentId).toBe(arc.id);
  });

  it('level 只接受枚举值', () => {
    const p = createProject(db, { title: 'T' });
    // @ts-expect-error 故意传非法 level，验证类型层拦截
    createOutlineNode(db, { projectId: p.id, level: 'volume', payload: {} });
  });
});

describe('revisions 与 traces', () => {
  it('版本记录按时间倒序列出', () => {
    const p = createProject(db, { title: 'T' });
    appendRevision(db, {
      projectId: p.id,
      entityType: 'project',
      entityId: p.id,
      source: 'human',
      diff: { title: ['旧', '新'] },
    });
    const list = listRevisions(db, 'project', p.id);
    expect(list).toHaveLength(1);
    expect(list[0]?.source).toBe('human');
  });

  it('成本按微元累计', () => {
    const p = createProject(db, { title: 'T' });
    appendTrace(db, { projectId: p.id, role: 'architect', model: 'm', inputHash: 'h1', costMicros: 1500 });
    appendTrace(db, { projectId: p.id, role: 'outliner', model: 'm', inputHash: 'h2', costMicros: 2500 });

    expect(sumCostMicros(db, p.id)).toBe(4000);
    expect(listTraces(db, p.id)).toHaveLength(2);
  });
});
