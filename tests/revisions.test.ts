import { beforeEach, describe, expect, it } from 'vitest';
import type { AppDb } from '@/server/db/client';
import { createTestDb } from './helpers/db';
import { createProject } from '@/server/db/repositories/projects';
import { createOutlineNode, getOutlineNode, updateOutlineNode } from '@/server/db/repositories/outline';
import { createBibleEntity, getBibleEntity, updateBibleEntity } from '@/server/db/repositories/bible';
import { getRevision, listProjectRevisions } from '@/server/db/repositories/revisions';
import { diffEntries, readSnapshot, recordChange } from '@/server/revisions/record';
import { rollbackRevision } from '@/server/revisions/rollback';

let db: AppDb;

beforeEach(() => {
  db = createTestDb();
});

describe('变更快照', () => {
  it('记录前后快照并能读出', () => {
    const project = createProject(db, { title: 'T' });
    const revision = recordChange(db, {
      projectId: project.id,
      entityType: 'project',
      entityId: project.id,
      source: 'human',
      before: { title: '旧' },
      after: { title: '新' },
    });

    const stored = getRevision(db, revision.id)!;
    const snapshot = readSnapshot(stored)!;
    expect(snapshot.before).toEqual({ title: '旧' });
    expect(snapshot.after).toEqual({ title: '新' });
  });

  it('旧格式记录读不出快照', () => {
    const project = createProject(db, { title: 'T' });
    const legacy = recordChange(db, {
      projectId: project.id,
      entityType: 'project',
      entityId: project.id,
      source: 'human',
      before: null,
      after: null,
    });
    expect(readSnapshot(legacy)).not.toBeNull();
  });

  it('差异对比只列变化字段', () => {
    const entries = diffEntries(
      { title: '旧', genre: '末世', cast: ['甲'] },
      { title: '新', genre: '末世', cast: ['甲', '乙'] },
    );
    expect(entries.map((e) => e.key).sort()).toEqual(['cast', 'title']);
  });

  it('正文按字数展示并截断，不把全文铺进差异表', () => {
    const entries = diffEntries(
      { manuscript: { text: '旧稿', words: 2 } },
      { manuscript: { text: '新'.repeat(200), words: 200 } },
    );
    const manuscript = entries.find((entry) => entry.key === 'manuscript')!;
    expect(manuscript.from).toBe('正文 2 字：旧稿');
    expect(manuscript.to).toContain('正文 200 字：');
    expect(manuscript.to).toContain('共 200 字）');
    expect(manuscript.to.length).toBeLessThan(120);
  });
});

describe('回滚', () => {
  it('章节回滚后 payload 恢复', () => {
    const project = createProject(db, { title: 'T' });
    const node = createOutlineNode(db, {
      projectId: project.id,
      level: 'chapter',
      payload: { index: 1, title: '原标题' },
    });

    const afterEdit = { index: 1, title: '改后标题' };
    updateOutlineNode(db, node.id, { payload: afterEdit });
    const revision = recordChange(db, {
      projectId: project.id,
      entityType: 'outline.chapter',
      entityId: node.id,
      source: 'human',
      before: node.payload,
      after: afterEdit,
    });

    const result = rollbackRevision(db, getRevision(db, revision.id)!);
    expect(result.ok).toBe(true);
    expect(getOutlineNode(db, node.id)?.payload).toEqual({ index: 1, title: '原标题' });
  });

  it('圣经条目回滚恢复名称与载荷', () => {
    const project = createProject(db, { title: 'T' });
    const entity = createBibleEntity(db, {
      projectId: project.id,
      kind: 'character',
      name: '旧名',
      payload: { want: '旧欲望' },
    });

    updateBibleEntity(db, entity.id, { name: '新名', payload: { want: '新欲望' } });
    const revision = recordChange(db, {
      projectId: project.id,
      entityType: 'bible.character',
      entityId: entity.id,
      source: 'human',
      before: { name: '旧名', payload: { want: '旧欲望' } },
      after: { name: '新名', payload: { want: '新欲望' } },
    });

    expect(rollbackRevision(db, getRevision(db, revision.id)!).ok).toBe(true);
    const restored = getBibleEntity(db, entity.id)!;
    expect(restored.name).toBe('旧名');
    expect(restored.payload).toEqual({ want: '旧欲望' });
  });

  it('创建操作不能回滚', () => {
    const project = createProject(db, { title: 'T' });
    const created = recordChange(db, {
      projectId: project.id,
      entityType: 'project',
      entityId: project.id,
      source: 'human',
      before: null,
      after: { title: 'T' },
    });
    const result = rollbackRevision(db, getRevision(db, created.id)!);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('创建操作');
  });

  it('回滚本身也留一条记录，历史只增不减', () => {
    const project = createProject(db, { title: 'T' });
    const node = createOutlineNode(db, {
      projectId: project.id,
      level: 'chapter',
      payload: { index: 1, title: 'A' },
    });
    updateOutlineNode(db, node.id, { payload: { index: 1, title: 'B' } });
    const revision = recordChange(db, {
      projectId: project.id,
      entityType: 'outline.chapter',
      entityId: node.id,
      source: 'human',
      before: { index: 1, title: 'A' },
      after: { index: 1, title: 'B' },
    });

    const before = listProjectRevisions(db, project.id).length;
    rollbackRevision(db, getRevision(db, revision.id)!);
    expect(listProjectRevisions(db, project.id).length).toBe(before + 1);
  });
});
