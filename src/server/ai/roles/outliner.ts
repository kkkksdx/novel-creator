import { ChapterBase, type Arc, type Chapter, type Foreshadow, type Premise } from '@/domain/schema';
import { runRules } from '@/domain/rules';
import type { BibleCharacterView, RuleFinding } from '@/domain/rules';
import type { Completer, GenerateResult, Issue } from '../orchestrate';
import { generate } from '../orchestrate';
import type { ChapterInput } from '../prompts';
import { prompts } from '../prompts';

export interface OutlineContext {
  profile: Premise['profile'];
  premise: Premise;
  arc: Arc;
  /** 已有章节：已锁定的视为只读输入，本批生成不会覆盖 */
  chapters: Chapter[];
  foreshadows: Foreshadow[];
  characters?: BibleCharacterView[];
  glossary?: string[];
}

const STAGE_LABELS = ['开端', '激励事件之后', '第一情节点之后', '中点', '至暗时刻', '高潮'] as const;

function stageFor(index: number, total: number): string {
  const ratio = total > 0 ? index / total : 0;
  if (ratio <= 0.1) return STAGE_LABELS[0];
  if (ratio <= 0.25) return STAGE_LABELS[1];
  if (ratio <= 0.5) return STAGE_LABELS[2];
  if (ratio <= 0.75) return STAGE_LABELS[3];
  if (ratio <= 0.9) return STAGE_LABELS[4];
  return STAGE_LABELS[5];
}

export function buildChapterInput(
  context: OutlineContext,
  index: number,
  total: number,
): ChapterInput {
  const previous = context.chapters.filter((c) => c.index < index);
  const recent = previous.slice(-5);
  const earlier = previous.slice(0, -5);

  const t = context.arc.turningPoints;
  const arcTurningPoints = [
    `激励事件：${t.inciting}`,
    `第一情节点：${t.plotPoint1}`,
    `中点：${t.midpoint}`,
    `至暗时刻：${t.allIsLost}`,
    `高潮：${t.climax}`,
  ].join('\n');

  return {
    profile: context.profile,
    genre: context.premise.genre,
    logline: context.premise.logline,
    theme: context.premise.theme,
    antiTheme: context.premise.antiTheme,
    protagonistWant: context.premise.protagonist.want,
    protagonistNeed: context.premise.protagonist.need,
    protagonistFlaw: context.premise.protagonist.flaw,
    antagonistWant: context.premise.antagonist.want,
    antagonistPower: context.premise.antagonist.power,
    arcTurningPoints,
    recentChapters: recent.map((c) => `第 ${c.index} 章 ${c.title}：${c.purpose}`).join('\n'),
    volumeSummary: earlier.map((c) => `第 ${c.index} 章：${c.purpose}`).join('\n'),
    openForeshadows: context.foreshadows
      .filter((f) => f.payoffChapter === null && f.status === 'open')
      .map((f) => `${f.name}（第 ${f.setupChapter} 章埋）`)
      .join('；'),
    index,
    arcStage: stageFor(index, total),
  };
}

/** 只报「本章」的问题；跨章问题留给整体校验 */
export function chapterIssues(context: OutlineContext, chaptersWithNew: Chapter[], index: number): Issue[] {
  const findings: RuleFinding[] = runRules({
    profile: context.profile,
    premise: context.premise,
    arc: context.arc,
    chapters: chaptersWithNew,
    foreshadows: context.foreshadows,
    characters: context.characters,
    glossary: context.glossary,
  });

  return findings
    .filter((f) => f.severity !== 'info' && f.ref?.kind === 'chapter' && f.ref.index === index)
    .map((f) => ({ ruleId: f.ruleId, message: f.message, field: f.field }));
}

export interface ChapterBatchOptions {
  context: OutlineContext;
  count: number;
  startIndex?: number;
  /** 生成一章后回调，用于落库与进度展示 */
  onChapter?: (chapter: Chapter, result: GenerateResult<Chapter>) => Promise<void> | void;
}

export interface ChapterBatchResult {
  generated: Chapter[];
  stoppedAt?: number;
  reason?: string;
  results: GenerateResult<Chapter>[];
}

/**
 * 串行生成：后一章依赖前一章，不做并行。
 * 任何一章交给人处理时立刻停止，避免错误往下累积。
 */
export async function generateChapterBatch(
  complete: Completer,
  options: ChapterBatchOptions,
): Promise<ChapterBatchResult> {
  const startIndex = options.startIndex ?? (options.context.chapters.at(-1)?.index ?? 0) + 1;
  const total = options.context.chapters.length + options.count;
  const work = [...options.context.chapters];
  const results: GenerateResult<Chapter>[] = [];
  const generated: Chapter[] = [];

  for (let offset = 0; offset < options.count; offset += 1) {
    const index = startIndex + offset;
    const input = buildChapterInput({ ...options.context, chapters: work }, index, total);

    const result = await generate(complete, {
      role: 'outliner',
      prompt: prompts.chapter,
      input,
      schema: ChapterBase,
      validate: (chapter) => {
        const candidate = { ...chapter, index };
        return chapterIssues(options.context, [...work, candidate], index);
      },
      maxRepairs: 1,
    });

    results.push(result);

    if (!result.value) {
      return { generated, stoppedAt: index, reason: 'needs_human', results };
    }

    const chapter = { ...result.value, index };
    generated.push(chapter);
    work.push(chapter);
    if (options.onChapter) await options.onChapter(chapter, result);
  }

  return { generated, results };
}
