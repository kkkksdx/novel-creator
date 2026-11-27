import { describe, expect, it } from 'vitest';
import { groupByChapter, isBlocking, sortFindings, summarize } from '@/domain/rules/report';
import type { RuleFinding } from '@/domain/rules';

const f = (severity: RuleFinding['severity'], ruleId: string, index?: number): RuleFinding => ({
  ruleId,
  severity,
  message: ruleId,
  ref: index === undefined ? undefined : { kind: 'chapter', index },
});

describe('校验报告', () => {
  it('按严重度排序，同级按章节序', () => {
    const sorted = sortFindings([f('info', 'R14', 9), f('error', 'R05', 3), f('warn', 'R08', 2), f('error', 'R02', 1)]);
    expect(sorted.map((x) => x.ruleId)).toEqual(['R02', 'R05', 'R08', 'R14']);
  });

  it('统计各严重度数量', () => {
    expect(summarize([f('error', 'R01'), f('warn', 'R08'), f('warn', 'R09'), f('info', 'R14')])).toEqual({
      errors: 1,
      warns: 2,
      infos: 1,
      total: 4,
    });
  });

  it('只有 error 阻断锁定', () => {
    expect(isBlocking([f('warn', 'R08')])).toBe(false);
    expect(isBlocking([f('warn', 'R08'), f('error', 'R02')])).toBe(true);
  });

  it('按章分组时全局问题归到 0', () => {
    const grouped = groupByChapter([f('error', 'R02', 2), f('warn', 'R15')]);
    expect(grouped.get(2)).toHaveLength(1);
    expect(grouped.get(0)).toHaveLength(1);
  });
});
