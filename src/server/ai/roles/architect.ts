import { z } from 'zod';
import { Arc, Premise } from '@/domain/schema';
import type { Completer, GenerateResult, Issue } from '../orchestrate';
import { generate } from '../orchestrate';
import { prompts, type ArcInput, type PremiseInput } from '../prompts';

/** 模型只负责“故事层”字段；profile / genre / targetWords 由项目决定 */
export const PremiseDraft = Premise.omit({ profile: true, targetWords: true, genre: true });
export type PremiseDraft = z.infer<typeof PremiseDraft>;

export const PremiseCandidates = z.array(PremiseDraft).min(1).max(3);
export type PremiseCandidates = z.infer<typeof PremiseCandidates>;

export interface PremiseDeps {
  project: { profile: 'webnovel' | 'literary'; genre: string; targetWords: number };
}

export function draftToPremise(draft: PremiseDraft, project: PremiseDeps['project']): Premise {
  return Premise.parse({
    ...draft,
    profile: project.profile,
    genre: project.genre || '未定',
    targetWords: project.targetWords,
  });
}

/** 三个候选之间必须真的不同，否则等于只给了一个 */
export function candidateIssues(candidates: PremiseDraft[]): Issue[] {
  const issues: Issue[] = [];
  const seen = new Set<string>();
  candidates.forEach((candidate, index) => {
    const key = candidate.logline.trim();
    if (seen.has(key)) {
      issues.push({
        ruleId: 'DUP',
        message: `第 ${index + 1} 个候选的卖点与前面重复，换一个处境`,
        field: 'logline',
      });
    }
    seen.add(key);
  });
  return issues;
}

export async function generatePremiseCandidates(
  complete: Completer,
  input: PremiseInput,
): Promise<GenerateResult<PremiseDraft[]>> {
  return generate(complete, {
    role: 'architect',
    tier: 'reasoner',
    prompt: prompts.premise,
    input,
    schema: PremiseCandidates,
    validate: candidateIssues,
    maxRepairs: 1,
  });
}

export interface ArcDeps {
  input: ArcInput;
}

/** 故事弧：转折点必须落在具体事件上，这里只做结构兜底，主观质量交人审 */
export function arcIssues(arc: Arc): Issue[] {
  const issues: Issue[] = [];
  const t = arc.turningPoints;
  const fields: Array<[keyof typeof t, string]> = [
    ['inciting', '激励事件'],
    ['plotPoint1', '第一情节点'],
    ['midpoint', '中点'],
    ['allIsLost', '至暗时刻'],
    ['climax', '高潮'],
  ];

  for (const [key, label] of fields) {
    if (t[key].trim().length < 8) {
      issues.push({
        ruleId: 'ARC-01',
        message: `${label}写得太短，要写清“发生了什么”`,
        field: `turningPoints.${key}`,
      });
    }
  }

  const unique = new Set(fields.map(([key]) => t[key].trim()));
  if (unique.size < fields.length) {
    issues.push({ ruleId: 'ARC-02', message: '有转折点内容重复', field: 'turningPoints' });
  }

  return issues;
}

export async function generateArc(
  complete: Completer,
  input: ArcDeps['input'],
): Promise<GenerateResult<Arc>> {
  return generate(complete, {
    role: 'architect',
    tier: 'reasoner',
    prompt: prompts.arc,
    input,
    schema: Arc,
    validate: arcIssues,
    maxRepairs: 1,
  });
}
