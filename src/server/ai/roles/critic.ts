import { ReviewFindingDraftList, reviewIssues, type ReviewFindingDraft } from '@/domain/review';
import type { Completer, GenerateResult } from '../orchestrate';
import { generate } from '../orchestrate';
import { prompts } from '../prompts';

export interface CriticOptions {
  chapterIndex: number;
  draftText: string;
  styleSample?: string;
}

/**
 * 审校：输出结构化意见。
 * quote 必须能在正文里找到，否则触发修复（最多 1 次），防止编造原文。
 */
export async function generateReview(
  complete: Completer,
  options: CriticOptions,
): Promise<GenerateResult<ReviewFindingDraft[]>> {
  return generate(complete, {
    role: 'critic',
    prompt: prompts.critic,
    input: {
      chapterIndex: options.chapterIndex,
      draftText: options.draftText,
      styleSample: options.styleSample ?? '',
    },
    schema: ReviewFindingDraftList,
    validate: (findings) => reviewIssues(findings, options.draftText),
    maxRepairs: 1,
  });
}
