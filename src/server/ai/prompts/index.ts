import {
  arcPrompt,
  beatPrompt,
  chapterPrompt,
  criticPrompt,
  draftPrompt,
  premisePrompt,
  repairPrompt,
  statePrompt,
  type ArcInput,
  type BeatInput,
  type ChapterInput,
  type CriticInput,
  type DraftInput,
  type PremiseInput,
  type RepairInput,
  type StateInput,
} from './templates';
import type { ChatMessage } from '../transport';

export interface PromptSpec<I> {
  id: string;
  version: string;
  build(input: I): ChatMessage[];
}

/**
 * 提示词注册表：带版本号，可回滚（ARC-07）。
 * 改提示词必须同时改 version，否则无法定位是哪一版产出的内容。
 */
export const prompts = {
  premise: {
    id: 'premise',
    version: 'premise/v1',
    build: premisePrompt,
  } satisfies PromptSpec<PremiseInput>,
  arc: {
    id: 'arc',
    version: 'arc/v1',
    build: arcPrompt,
  } satisfies PromptSpec<ArcInput>,
  chapter: {
    id: 'chapter',
    version: 'chapter/v1',
    build: chapterPrompt,
  } satisfies PromptSpec<ChapterInput>,
  beat: {
    id: 'beat',
    version: 'beat/v1',
    build: beatPrompt,
  } satisfies PromptSpec<BeatInput>,
  draft: {
    id: 'draft',
    version: 'draft/v1',
    build: draftPrompt,
  } satisfies PromptSpec<DraftInput>,
  critic: {
    id: 'critic',
    version: 'critic/v1',
    build: criticPrompt,
  } satisfies PromptSpec<CriticInput>,
  state: {
    id: 'state',
    version: 'state/v1',
    build: statePrompt,
  } satisfies PromptSpec<StateInput>,
  repair: {
    id: 'repair',
    version: 'repair/v1',
    build: repairPrompt,
  } satisfies PromptSpec<RepairInput>,
};

export type PromptId = keyof typeof prompts;
export { hasUnresolvedPlaceholder, render } from './render';
export type {
  ArcInput,
  BeatInput,
  ChapterInput,
  CriticInput,
  DraftInput,
  PremiseInput,
  RepairInput,
  StateInput,
} from './templates';
