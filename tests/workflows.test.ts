import { beforeEach, describe, expect, it } from 'vitest';
import type { AppDb } from '@/server/db/client';
import { createTestDb } from './helpers/db';
import { createProject } from '@/server/db/repositories/projects';
import { createOutlineNode, getOutlineNode } from '@/server/db/repositories/outline';
import { listBeats } from '@/server/db/repositories/beats';
import { listReviewFindings } from '@/server/db/repositories/review-findings';
import { runChapterAction } from '@/server/workflows/chapter-actions';
import type { Completer } from '@/server/ai/orchestrate';
import type { CompletionResult } from '@/server/ai/gateway';

let db: AppDb;
let projectId: string;
let chapterId: string;

const reply = (content: string): CompletionResult => ({
  content,
  model: 'fake',
  tokensIn: 1,
  tokensOut: 1,
  costMicros: 1,
  durationMs: 1,
});

const scripted = (...contents: string[]): Completer => {
  let index = 0;
  return async () => reply(contents[Math.min(index++, contents.length - 1)]!);
};

const beat = (kind: 'scene' | 'sequel', goal: string) => ({
  kind,
  goal,
  conflict: '对方要搜屋',
  outcome: '被迫开门',
  infoGain: '配额令是真的',
});

beforeEach(() => {
  db = createTestDb();
  const project = createProject(db, { title: 'T', profile: 'webnovel', genre: '末世' });
  projectId = project.id;

  createOutlineNode(db, {
    projectId,
    level: 'premise',
    payload: {
      logline: '末世里守书的人',
      theme: '守住的人最后要放弃',
      antiTheme: '放弃是背叛',
      protagonistWant: '保住书',
      protagonistNeed: '被记住',
      protagonistFlaw: '拒绝改变',
      antagonistWant: '烧掉纸',
      mainObstacle: '配额令',
      whyNow: '下批审批',
      endingDirection: '用书换人',
      tone: '冷峻',
    },
  });

  const node = createOutlineNode(db, {
    projectId,
    level: 'chapter',
    sortIndex: 1,
    payload: {
      index: 1,
      title: '第一场雨',
      purpose: '巡逻队上门征收纸张，陈默把书藏进地窖',
      conflict: '征收',
      cost: '口粮',
      valueShift: { from: '还能撑', to: '撑不住' },
      hook: '记号',
      hookStrength: 4,
      pov: '陈默',
      time: '入冬',
      place: '旧书店',
      cast: ['陈默'],
      setup: [],
      payoff: [],
      targetWords: 3000,
      manuscript: { text: '雨水砸在青石板上。', words: 9 },
    },
  });
  chapterId = node.id;
});

describe('长动作工作流', () => {
  it('生成节拍并落库', async () => {
    const result = await runChapterAction(
      db,
      projectId,
      chapterId,
      'beats',
      { complete: scripted(JSON.stringify([beat('scene', '拦住巡逻队'), beat('sequel', '想办法藏书'), beat('scene', '交出一部分')])) },
    );

    expect(result.ok).toBe(true);
    expect(result.message).toContain('3 个节拍');
    expect(listBeats(db, chapterId)).toHaveLength(3);
  });

  it('审校产出意见', async () => {
    const result = await runChapterAction(
      db,
      projectId,
      chapterId,
      'review',
      {
        complete: scripted(
          JSON.stringify([
            {
              category: '节奏',
              severity: 'warn',
              quote: '雨水砸在青石板上',
              issue: '开场太短',
              suggestion: '补一句环境',
            },
          ]),
        ),
      },
    );

    expect(result.ok).toBe(true);
    expect(listReviewFindings(db, chapterId)).toHaveLength(1);
  });

  it('锁定章节直接拒绝，不调模型', async () => {
    const node = getOutlineNode(db, chapterId)!;
    const db2 = db;
    db2.update((await import('@/server/db/schema')).outlineNodes)
      .set({ status: 'locked' })
      .where((await import('drizzle-orm')).eq((await import('@/server/db/schema')).outlineNodes.id, node.id))
      .run();

    let called = 0;
    const result = await runChapterAction(db, projectId, chapterId, 'beats', {
      complete: async () => {
        called += 1;
        return reply('[]');
      },
    });

    expect(result.ok).toBe(false);
    expect(result.message).toContain('已锁定');
    expect(called).toBe(0);
  });

  it('没有正文时审校被拒', async () => {
    const schema = await import('@/server/db/schema');
    const eq = (await import('drizzle-orm')).eq;
    db.update(schema.outlineNodes)
      .set({ payload: { index: 1, title: '空章', purpose: '目的', conflict: '', cost: '', valueShift: { from: 'a', to: 'b' }, hook: '', pov: '陈默', time: '', place: '', cast: ['陈默'], setup: [], payoff: [], targetWords: 3000 } })
      .where(eq(schema.outlineNodes.id, chapterId))
      .run();

    const result = await runChapterAction(db, projectId, chapterId, 'review', {
      complete: scripted('[]'),
    });
    expect(result.ok).toBe(false);
    expect(result.message).toContain('还没有正文');
  });

  it('中止时返回「已中止」，不写入', async () => {
    const result = await runChapterAction(db, projectId, chapterId, 'beats', {
      complete: async () => {
        const error = new Error('aborted');
        error.name = 'AbortError';
        throw error;
      },
    });

    expect(result.ok).toBe(false);
    expect(result.message).toBe('已中止');
    expect(listBeats(db, chapterId)).toHaveLength(0);
  });
});
