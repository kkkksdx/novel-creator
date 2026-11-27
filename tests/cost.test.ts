import { beforeEach, describe, expect, it } from 'vitest';
import type { AppDb } from '@/server/db/client';
import { createTestDb } from './helpers/db';
import { createProject } from '@/server/db/repositories/projects';
import { appendTrace, summarizeTraces } from '@/server/db/repositories/traces';

let db: AppDb;
let projectId: string;

beforeEach(() => {
  db = createTestDb();
  projectId = createProject(db, { title: 'T' }).id;
});

const trace = (role: string, costMicros: number, ok = true, tokensIn = 100, tokensOut = 200) =>
  appendTrace(db, {
    projectId,
    role,
    model: 'm',
    inputHash: 'h',
    tokensIn,
    tokensOut,
    costMicros,
    ok,
  });

describe('成本汇总', () => {
  it('没有调用时全为零', () => {
    expect(summarizeTraces(db, projectId)).toEqual({
      calls: 0,
      failures: 0,
      costMicros: 0,
      tokensIn: 0,
      tokensOut: 0,
      byRole: [],
    });
  });

  it('按角色聚合，并按花费倒序', () => {
    trace('writer', 300);
    trace('outliner', 100);
    trace('writer', 200);

    const summary = summarizeTraces(db, projectId);
    expect(summary.calls).toBe(3);
    expect(summary.costMicros).toBe(600);
    expect(summary.tokensIn).toBe(300);
    expect(summary.byRole.map((r) => r.role)).toEqual(['writer', 'outliner']);
    expect(summary.byRole[0]).toMatchObject({ calls: 2, costMicros: 500 });
  });

  it('失败调用计入 failures 但仍计花费', () => {
    trace('critic', 50, false);
    const summary = summarizeTraces(db, projectId);
    expect(summary.failures).toBe(1);
    expect(summary.costMicros).toBe(50);
  });
});
