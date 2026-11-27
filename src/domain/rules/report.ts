import type { RuleFinding, Severity } from './types';

export interface RuleSummary {
  errors: number;
  warns: number;
  infos: number;
  total: number;
}

const ORDER: Record<Severity, number> = { error: 0, warn: 1, info: 2 };

export function summarize(findings: RuleFinding[]): RuleSummary {
  return {
    errors: findings.filter((f) => f.severity === 'error').length,
    warns: findings.filter((f) => f.severity === 'warn').length,
    infos: findings.filter((f) => f.severity === 'info').length,
    total: findings.length,
  };
}

/** 严重度优先，其次章节序，保证界面每次渲染顺序一致 */
export function sortFindings(findings: RuleFinding[]): RuleFinding[] {
  return [...findings].sort((a, b) => {
    const bySeverity = ORDER[a.severity] - ORDER[b.severity];
    if (bySeverity !== 0) return bySeverity;
    const ai = a.ref?.index ?? Number.MAX_SAFE_INTEGER;
    const bi = b.ref?.index ?? Number.MAX_SAFE_INTEGER;
    if (ai !== bi) return ai - bi;
    return a.ruleId.localeCompare(b.ruleId);
  });
}

/** error 阻断“锁定”，warn/info 只提示 */
export function isBlocking(findings: RuleFinding[]): boolean {
  return findings.some((f) => f.severity === 'error');
}

export function groupByChapter(findings: RuleFinding[]): Map<number, RuleFinding[]> {
  const map = new Map<number, RuleFinding[]>();
  for (const finding of findings) {
    const key = finding.ref?.index ?? 0;
    const bucket = map.get(key);
    if (bucket) bucket.push(finding);
    else map.set(key, [finding]);
  }
  return map;
}
