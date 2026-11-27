import { ChapterBase, type Chapter } from '@/domain/schema';
import type { Completer, Issue } from './orchestrate';
import { extractJson, mergeWhitelist } from './orchestrate';
import { prompts } from './prompts';

export interface RepairResult {
  status: 'repaired' | 'needs_human';
  chapter?: Chapter;
  issues: Issue[];
  raw?: string;
}

function uniqueFields(issues: Issue[]): string[] {
  return [...new Set(issues.map((i) => i.field).filter((f): f is string => Boolean(f)))];
}

/**
 * 一键修：拿现有章节 + 已知问题去要一次修复。
 * 只接受白名单字段的改动，其余原值回落；修完重新校验，没修好就如实返回问题。
 */
export async function repairChapter(
  complete: Completer,
  options: {
    chapter: Chapter;
    issues: Issue[];
    validate: (chapter: Chapter) => Issue[];
  },
): Promise<RepairResult> {
  const { chapter, issues, validate } = options;

  if (issues.length === 0) return { status: 'repaired', chapter, issues: [] };

  const whitelist = uniqueFields(issues);
  if (whitelist.length === 0) {
    return { status: 'needs_human', issues, raw: undefined };
  }

  const messages = prompts.repair.build({
    failedRules: issues.map((i) => `${i.ruleId} ${i.message}`),
    whitelistFields: whitelist,
    previous: JSON.stringify(chapter),
  });

  const response = await complete({
    role: 'outliner',
    messages,
    json: true,
    temperature: 0.4,
    maxTokens: 2_000,
  });

  let next: unknown;
  try {
    next = extractJson(response.content);
  } catch {
    return { status: 'needs_human', issues, raw: response.content };
  }

  if (typeof next !== 'object' || next === null || Array.isArray(next)) {
    return { status: 'needs_human', issues, raw: response.content };
  }

  const merged = mergeWhitelist(
    chapter as unknown as Record<string, unknown>,
    next as Record<string, unknown>,
    whitelist,
  );

  const parsed = ChapterBase.safeParse(merged);
  if (!parsed.success) {
    return { status: 'needs_human', issues, raw: response.content };
  }

  const remaining = validate(parsed.data);
  return remaining.length === 0
    ? { status: 'repaired', chapter: parsed.data, issues: [], raw: response.content }
    : { status: 'needs_human', issues: remaining, raw: response.content };
}
