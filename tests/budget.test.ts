import { beforeEach, describe, expect, it } from 'vitest';
import type { AppDb } from '@/server/db/client';
import { createTestDb } from './helpers/db';
import { createProject } from '@/server/db/repositories/projects';
import { appendTrace } from '@/server/db/repositories/traces';
import { loadAiConfig } from '@/server/ai/config';
import { BudgetError, assertBudget, checkBudget, estimateCostMicros } from '@/server/ai/budget';

let db: AppDb;
const config = loadAiConfig({} as NodeJS.ProcessEnv);

beforeEach(() => {
  db = createTestDb();
});

describe('预算估算', () => {
  it('输入越长预估越高', () => {
    const short = estimateCostMicros([{ role: 'user', content: '短' }], 100, config);
    const long = estimateCostMicros([{ role: 'user', content: '长'.repeat(3000) }], 100, config);
    expect(long).toBeGreaterThan(short);
  });

  it('输出 token 也算进预估', () => {
    const low = estimateCostMicros([{ role: 'user', content: '写一章' }], 100, config);
    const high = estimateCostMicros([{ role: 'user', content: '写一章' }], 10_000, config);
    expect(high).toBeGreaterThan(low);
  });
});

describe('预算闸门', () => {
  it('未超限时放行', () => {
    const project = createProject(db, { title: 'T' });
    expect(() => assertBudget(db, project.id, 1_000_000, 100)).not.toThrow();
  });

  it('已花费用累计后再判断', () => {
    const project = createProject(db, { title: 'T' });
    appendTrace(db, { projectId: project.id, role: 'x', model: 'm', inputHash: 'h', costMicros: 900_000 });

    const check = checkBudget(db, project.id, 1_000_000, 200_000);
    expect(check.ok).toBe(false);
    expect(check.spentMicros).toBe(900_000);
    expect(check.projectedMicros).toBe(1_100_000);
  });

  it('超限抛出带明细的错误', () => {
    const project = createProject(db, { title: 'T' });
    try {
      assertBudget(db, project.id, 100_000, 500_000);
      throw new Error('应当抛错');
    } catch (error) {
      expect(error).toBeInstanceOf(BudgetError);
      const budgetError = error as BudgetError;
      expect(budgetError.detail.limitMicros).toBe(100_000);
      expect(budgetError.message).toContain('超出预算');
    }
  });
});
