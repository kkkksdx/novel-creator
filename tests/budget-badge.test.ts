import { beforeEach, describe, expect, it } from 'vitest';
import type { AppDb } from '@/server/db/client';
import { createTestDb } from './helpers/db';
import { createProject } from '@/server/db/repositories/projects';
import { appendTrace, sumCostSince } from '@/server/db/repositories/traces';
import { dailyBudgetMicros } from '@/server/ai/config';

let db: AppDb;
let projectId: string;

beforeEach(() => {
  db = createTestDb();
  projectId = createProject(db, { title: 'T' }).id;
});

describe('今日花费', () => {
  it('只统计时间窗口内的调用', () => {
    appendTrace(db, { projectId, role: 'writer', model: 'm', inputHash: 'h1', costMicros: 1000 });
    appendTrace(db, { projectId, role: 'critic', model: 'm', inputHash: 'h2', costMicros: 2000 });

    const today = sumCostSince(db, projectId, new Date(Date.now() - 60_000));
    expect(today.costMicros).toBe(3000);
    expect(today.calls).toBe(2);
  });

  it('时间窗口外的不计入', () => {
    appendTrace(db, { projectId, role: 'writer', model: 'm', inputHash: 'h1', costMicros: 1000 });
    const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
    expect(sumCostSince(db, projectId, tomorrow)).toEqual({ costMicros: 0, calls: 0 });
  });

  it('别的项目不算进来', () => {
    const other = createProject(db, { title: 'Other' }).id;
    appendTrace(db, { projectId: other, role: 'writer', model: 'm', inputHash: 'h', costMicros: 9999 });
    const today = sumCostSince(db, projectId, new Date(Date.now() - 60_000));
    expect(today.costMicros).toBe(0);
  });
});

describe('日预算', () => {
  it('默认 2 元', () => {
    expect(dailyBudgetMicros({} as NodeJS.ProcessEnv)).toBe(2_000_000);
  });

  it('可被环境变量覆盖', () => {
    expect(dailyBudgetMicros({ BUDGET_PER_DAY: '5.5' } as unknown as NodeJS.ProcessEnv)).toBe(5_500_000);
  });
});
