import { z } from 'zod';
import { Beat, type Chapter } from '@/domain/schema';
import type { Completer, GenerateResult, Issue } from '../orchestrate';
import { generate } from '../orchestrate';
import { prompts } from '../prompts';

/** 模型不负责 chapterIndex，落库时统一注入 */
export const BeatDraft = Beat.omit({ chapterIndex: true });
export type BeatDraft = z.infer<typeof BeatDraft>;

export const BeatDraftList = z.array(BeatDraft).min(2).max(5);

export function beatIssues(drafts: BeatDraft[]): Issue[] {
  const issues: Issue[] = [];

  const kinds = new Set(drafts.map((d) => d.kind));
  if (kinds.size < 2) {
    issues.push({
      ruleId: 'BEAT-01',
      message: '全是同一种节拍，scene 与 sequel 要交替',
      field: 'kind',
    });
  }

  if (drafts.at(-1)?.kind === 'sequel') {
    issues.push({
      ruleId: 'BEAT-02',
      message: '最后一个节拍是 sequel，收不到本章的价值转折上',
      field: 'kind',
    });
  }

  return issues;
}

export function withChapterIndex(drafts: BeatDraft[], chapterIndex: number): Beat[] {
  return drafts.map((draft) => Beat.parse({ ...draft, chapterIndex }));
}

export async function generateBeats(
  complete: Completer,
  chapter: Chapter,
): Promise<GenerateResult<BeatDraft[]>> {
  return generate(complete, {
    role: 'outliner',
    prompt: prompts.beat,
    input: {
      chapterIndex: chapter.index,
      chapterTitle: chapter.title,
      purpose: chapter.purpose,
      conflict: chapter.conflict,
      cost: chapter.cost,
      valueShiftFrom: chapter.valueShift.from,
      valueShiftTo: chapter.valueShift.to,
    },
    schema: BeatDraftList,
    validate: beatIssues,
    maxRepairs: 1,
  });
}
