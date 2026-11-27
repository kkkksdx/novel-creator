import type { AppDb } from '@/server/db/client';
import { sumCostMicros } from '@/server/db/repositories/traces';
import { computeCostMicros, type AiConfig } from './config';
import type { ChatMessage } from './transport';

export class BudgetError extends Error {
  readonly code = 'BUDGET';

  constructor(
    message: string,
    readonly detail: { spentMicros: number; projectedMicros: number; limitMicros: number },
  ) {
    super(message);
    this.name = 'BudgetError';
  }
}

/**
 * 中文按约 1.5 字/token 粗估。
 * 目的是拦住"明显超预算"的请求，不追求精确——真实用量以返回的 usage 为准。
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 1.5);
}

export function estimateCostMicros(
  messages: ChatMessage[],
  maxOutputTokens: number,
  config: AiConfig,
): number {
  const inputTokens = messages.reduce((sum, m) => sum + estimateTokens(m.content), 0);
  return computeCostMicros(inputTokens, maxOutputTokens, config);
}

export interface BudgetCheck {
  ok: boolean;
  spentMicros: number;
  projectedMicros: number;
  limitMicros: number;
}

export function checkBudget(
  db: AppDb,
  projectId: string,
  limitMicros: number,
  additionalMicros: number,
): BudgetCheck {
  const spentMicros = sumCostMicros(db, projectId);
  const projectedMicros = spentMicros + additionalMicros;
  return {
    ok: projectedMicros <= limitMicros,
    spentMicros,
    projectedMicros,
    limitMicros,
  };
}

/** 超预算直接拒绝并说明，不"先跑了再说"（AGT-03） */
export function assertBudget(
  db: AppDb,
  projectId: string,
  limitMicros: number,
  additionalMicros: number,
): void {
  const check = checkBudget(db, projectId, limitMicros, additionalMicros);
  if (check.ok) return;

  const yuan = (micros: number) => (micros / 1_000_000).toFixed(2);
  throw new BudgetError(
    `超出预算：已用 ${yuan(check.spentMicros)} 元，本次预计 ${yuan(additionalMicros)} 元，上限 ${yuan(check.limitMicros)} 元`,
    {
      spentMicros: check.spentMicros,
      projectedMicros: check.projectedMicros,
      limitMicros: check.limitMicros,
    },
  );
}
