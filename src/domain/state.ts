import { z } from 'zod';

export const StateEntry = z.object({
  character: z.string().trim().min(1, '角色名不能为空'),
  location: z.string().trim().max(60).default(''),
  condition: z.string().trim().max(120).default(''),
  knows: z.array(z.string().trim().min(1)).default([]),
  holds: z.array(z.string().trim().min(1)).default([]),
  relations: z
    .array(z.object({ with: z.string().min(1), change: z.string().min(1) }))
    .default([]),
});
export type StateEntry = z.infer<typeof StateEntry>;

export const StateLedgerDraft = z.object({
  chapterIndex: z.number().int().positive(),
  entries: z.array(StateEntry).min(1, '至少记录一个角色的状态'),
  worldFacts: z.array(z.string().trim().min(1)).default([]),
  openThreads: z.array(z.string().trim().min(1)).default([]),
});
export type StateLedgerDraft = z.infer<typeof StateLedgerDraft>;

export interface LedgerConflict {
  ruleId: string;
  message: string;
  field?: string;
}

/**
 * 确定性冲突检测：状态里出现圣经中不存在的角色，就是硬伤。
 * 名字比对用「去空白 + 全等」，不做模糊匹配——模糊匹配会掩盖真问题。
 */
export function ledgerIssues(
  ledger: StateLedgerDraft,
  knownCharacters: string[],
): LedgerConflict[] {
  const known = new Set(knownCharacters.map((name) => name.trim()));
  const conflicts: LedgerConflict[] = [];

  if (!known.size) return conflicts;

  ledger.entries.forEach((entry, index) => {
    if (!known.has(entry.character.trim())) {
      conflicts.push({
        ruleId: 'STATE-01',
        message: `状态里的「${entry.character}」不在故事圣经中`,
        field: `entries.${index}.character`,
      });
    }
  });

  return conflicts;
}

/** 给上下文/界面用的单行摘要 */
export function summarizeLedger(ledger: StateLedgerDraft): string {
  return ledger.entries
    .map((entry) => {
      const where = entry.location ? `@${entry.location}` : '';
      const knows = entry.knows.length ? ` 知${entry.knows.length}` : '';
      const holds = entry.holds.length ? ` 持${entry.holds.length}` : '';
      return `${entry.character}${where}${knows}${holds}`;
    })
    .join('；');
}
