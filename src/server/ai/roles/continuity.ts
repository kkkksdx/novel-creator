import { StateLedgerDraft, ledgerIssues, type StateLedgerDraft as Ledger } from '@/domain/state';
import type { Completer, GenerateResult, Issue } from '../orchestrate';
import { generate } from '../orchestrate';
import { prompts } from '../prompts';

export interface ContinuityOptions {
  chapterIndex: number;
  draftText: string;
  knownCharacters: string[];
}

function validate(ledger: Ledger, chapterIndex: number, knownCharacters: string[]): Issue[] {
  const issues: Issue[] = [];

  if (ledger.chapterIndex !== chapterIndex) {
    issues.push({
      ruleId: 'STATE-02',
      message: `状态里的章号是 ${ledger.chapterIndex}，应为 ${chapterIndex}`,
      field: 'chapterIndex',
    });
  }

  for (const conflict of ledgerIssues(ledger, knownCharacters)) {
    issues.push({ ruleId: conflict.ruleId, message: conflict.message, field: conflict.field });
  }

  return issues;
}

/** 抽出本章结束时的世界状态，并与圣经核对 */
export async function generateLedger(
  complete: Completer,
  options: ContinuityOptions,
): Promise<GenerateResult<Ledger>> {
  return generate(complete, {
    role: 'continuity',
    prompt: prompts.state,
    input: {
      chapterIndex: options.chapterIndex,
      draftText: options.draftText,
      knownCharacters: options.knownCharacters.join('、'),
    },
    schema: StateLedgerDraft,
    validate: (ledger) => validate(ledger, options.chapterIndex, options.knownCharacters),
    maxRepairs: 1,
  });
}
