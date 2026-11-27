'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getDb } from '@/server/db/client';
import {
  createOutlineNode,
  getOutlineNode,
  listOutlineNodes,
  updateOutlineNode,
} from '@/server/db/repositories/outline';
import { recordChange } from '@/server/revisions/record';
import { buildOutlineContext } from '@/server/outline/context';
import { canUnlock, generationBlocked } from '@/server/outline/lock';
import { chapterIssues } from '@/server/ai/roles/outliner';
import { generateBeats, withChapterIndex } from '@/server/ai/roles/beat';
import { replaceBeats } from '@/server/db/repositories/beats';
import { replaceReviewFindings, setReviewStatus } from '@/server/db/repositories/review-findings';
import { listBibleEntities } from '@/server/db/repositories/bible';
import { generateReview } from '@/server/ai/roles/critic';
import { generateLedger } from '@/server/ai/roles/continuity';
import { replaceLedger } from '@/server/db/repositories/state-ledgers';
import { summarizeLedger } from '@/domain/state';
import { repairChapter } from '@/server/ai/repair';
import { createGateway } from '@/server/ai/gateway';
import { createDeepSeekTransport } from '@/server/ai/transport';
import { loadAiConfig } from '@/server/ai/config';
import { assertBudget, estimateCostMicros } from '@/server/ai/budget';
import { BUDGET_PER_OUTLINE_MICROS } from '@/server/ai/config';

const basePath = (projectId: string) => `/projects/${projectId}/outline`;
const fail = (projectId: string, message: string) =>
  `${basePath(projectId)}?error=${encodeURIComponent(message)}`;
const notice = (projectId: string, message: string) =>
  `${basePath(projectId)}?msg=${encodeURIComponent(message)}`;

/** 生成类动作的前置校验：锁定章节一律拒绝 */
function rejectIfLocked(projectId: string, node: { status: string } | undefined): void {
  if (!node) return;
  const blocked = generationBlocked(node as Parameters<typeof generationBlocked>[0]);
  if (blocked) redirect(notice(projectId, blocked));
}

function splitList(value: FormDataEntryValue | null): string[] {
  return String(value ?? '')
    .split(/[,，、]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export async function createChapterAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get('projectId') ?? '');
  if (!projectId) redirect('/');

  const db = getDb();
  const chapters = listOutlineNodes(db, projectId, 'chapter');
  const nextIndex = chapters.length + 1;

  const node = createOutlineNode(db, {
    projectId,
    level: 'chapter',
    sortIndex: nextIndex,
    payload: {
      index: nextIndex,
      title: `第 ${nextIndex} 章`,
      purpose: '',
      conflict: '',
      cost: '',
      valueShift: { from: '', to: '' },
      hook: '',
      pov: '',
      time: '',
      place: '',
      cast: [],
      setup: [],
      payoff: [],
      targetWords: 3000,
    },
  });

  recordChange(db, {
    projectId,
    entityType: 'outline.chapter',
    entityId: node.id,
    source: 'human',
    before: null,
    after: node.payload,
  });

  revalidatePath(basePath(projectId));
  redirect(basePath(projectId));
}

export async function saveChapterAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get('projectId') ?? '');
  const id = String(formData.get('id') ?? '');
  if (!projectId || !id) redirect('/');

  const index = Number(formData.get('index') ?? 0);
  if (!Number.isInteger(index) || index < 1) redirect(fail(projectId, '章节序号不合法'));

  const title = String(formData.get('title') ?? '').trim();
  const strengthRaw = String(formData.get('hookStrength') ?? '');
  const strength = strengthRaw ? Number(strengthRaw) : undefined;
  const beat = String(formData.get('beatType') ?? '');

  const payload: Record<string, unknown> = {
    index,
    title,
    purpose: String(formData.get('purpose') ?? '').trim(),
    conflict: String(formData.get('conflict') ?? '').trim(),
    cost: String(formData.get('cost') ?? '').trim(),
    valueShift: {
      from: String(formData.get('valueShiftFrom') ?? '').trim(),
      to: String(formData.get('valueShiftTo') ?? '').trim(),
    },
    hook: String(formData.get('hook') ?? '').trim(),
    pov: String(formData.get('pov') ?? '').trim(),
    time: String(formData.get('time') ?? '').trim(),
    place: String(formData.get('place') ?? '').trim(),
    cast: splitList(formData.get('cast')),
    setup: splitList(formData.get('setup')),
    payoff: splitList(formData.get('payoff')),
    targetWords: Number(formData.get('targetWords') ?? 3000) || 3000,
  };

  if (typeof strength === 'number' && Number.isInteger(strength) && strength >= 1 && strength <= 5) {
    payload.hookStrength = strength;
  }
  if (beat === '爽点' || beat === '虐点' || beat === '铺垫' || beat === '转折') {
    payload.beatType = beat;
  }

  const db = getDb();
  const existing = getOutlineNode(db, id);
  rejectIfLocked(projectId, existing);
  updateOutlineNode(db, id, { payload });
  recordChange(db, {
    projectId,
    entityType: 'outline.chapter',
    entityId: id,
    source: 'human',
    before: existing?.payload ?? null,
    after: payload,
  });

  revalidatePath(basePath(projectId));
  redirect(basePath(projectId));
}

/** 一键修：只改被规则点名的字段，改完重新校验 */
export async function fixChapterAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get('projectId') ?? '');
  const chapterId = String(formData.get('chapterId') ?? '');
  if (!projectId || !chapterId) redirect('/');

  const db = getDb();
  const context = buildOutlineContext(db, projectId);
  if (!context) redirect('/');
  if (!context.premise || !context.arc) {
    redirect(notice(projectId, '种子或故事弧不完整，先补齐再修'));
  }

  const position = context.chapterNodes.findIndex((node) => node.id === chapterId);
  const chapter = context.chapters[position];
  if (!chapter) redirect(notice(projectId, '章节不存在'));
  rejectIfLocked(projectId, context.chapterNodes[position]);

  const ruleContext = {
    profile: context.premise.profile,
    premise: context.premise,
    arc: context.arc,
    chapters: context.chapters,
    foreshadows: context.foreshadows,
    characters: context.characters,
    glossary: context.glossary,
  };

  const issues = chapterIssues(ruleContext, context.chapters, chapter.index).filter(
    (issue) => issue.field !== undefined,
  );

  if (issues.length === 0) redirect(notice(projectId, '这一章没有需要自动修的问题'));

  const config = loadAiConfig();
  if (!config.apiKey) redirect(notice(projectId, '未配置 DEEPSEEK_API_KEY，无法调用模型'));

  const estimate = estimateCostMicros(
    [{ role: 'user', content: JSON.stringify(chapter) }],
    2_000,
    config,
  );

  try {
    assertBudget(db, projectId, BUDGET_PER_OUTLINE_MICROS, estimate);
  } catch (error) {
    redirect(notice(projectId, error instanceof Error ? error.message : '超出预算'));
  }

  const gateway = createGateway({
    config,
    transport: createDeepSeekTransport(config),
    db,
    projectId,
  });

  let result;
  try {
    result = await repairChapter(gateway.complete, {
      chapter,
      issues,
      validate: (candidate) =>
        chapterIssues(
          ruleContext,
          [...context.chapters.filter((c) => c.index !== chapter.index), candidate],
          chapter.index,
        ),
    });
  } catch (error) {
    redirect(notice(projectId, `模型调用失败：${error instanceof Error ? error.message : String(error)}`));
  }

  if (result.status === 'repaired' && result.chapter) {
    updateOutlineNode(db, chapterId, {
      payload: result.chapter as unknown as Record<string, unknown>,
    });
    recordChange(db, {
      projectId,
      entityType: 'outline.chapter',
      entityId: chapterId,
      source: 'agent',
      before: chapter as unknown as Record<string, unknown>,
      after: result.chapter as unknown as Record<string, unknown>,
      note: `一键修：${issues.map((i) => i.ruleId).join(',')}`,
    });
    revalidatePath(basePath(projectId));
    redirect(notice(projectId, '已修复'));
  }

  const remaining = result.issues.map((issue) => issue.message).join('；') || '模型未给出有效修改';
  redirect(notice(projectId, `模型没能修好：${remaining}`));
}

/** 生成章节节拍：整章替换，旧的软删 */
export async function generateBeatsAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get('projectId') ?? '');
  const chapterId = String(formData.get('chapterId') ?? '');
  if (!projectId || !chapterId) redirect('/');

  const db = getDb();
  const context = buildOutlineContext(db, projectId);
  if (!context) redirect('/');

  const position = context.chapterNodes.findIndex((node) => node.id === chapterId);
  const chapter = context.chapters[position];
  if (!chapter) redirect(notice(projectId, '章节不存在'));
  if (!chapter.purpose.trim()) redirect(notice(projectId, '这一章还没有目的，先生成章节大纲'));
  rejectIfLocked(projectId, context.chapterNodes[position]);

  const config = loadAiConfig();
  if (!config.apiKey) redirect(notice(projectId, '未配置 DEEPSEEK_API_KEY，无法生成节拍'));

  const estimate = estimateCostMicros(
    [{ role: 'user', content: JSON.stringify(chapter) }],
    1_500,
    config,
  );

  try {
    assertBudget(db, projectId, BUDGET_PER_OUTLINE_MICROS, estimate);
  } catch (error) {
    redirect(notice(projectId, error instanceof Error ? error.message : '超出预算'));
  }

  const gateway = createGateway({
    config,
    transport: createDeepSeekTransport(config),
    db,
    projectId,
  });

  let result;
  try {
    result = await generateBeats(gateway.complete, chapter);
  } catch (error) {
    redirect(notice(projectId, `模型调用失败：${error instanceof Error ? error.message : String(error)}`));
  }

  if (!result.value) {
    const why = result.issues.map((issue) => issue.message).join('；') || '模型没有给出可用节拍';
    redirect(notice(projectId, `节拍生成失败：${why}`));
  }

  const beats = withChapterIndex(result.value, chapter.index);
  replaceBeats(db, projectId, chapterId, beats);

  recordChange(db, {
    projectId,
    entityType: 'outline.chapter',
    entityId: chapterId,
    source: 'agent',
    before: { beatCount: null },
    after: { beatCount: beats.length, kinds: beats.map((b) => b.kind) },
    note: '生成节拍',
  });

  revalidatePath(basePath(projectId));
  redirect(notice(projectId, `已生成 ${beats.length} 个节拍`));
}

/** 审校：产出结构化意见，替换上一轮未处理的意见 */
export async function reviewChapterAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get('projectId') ?? '');
  const chapterId = String(formData.get('chapterId') ?? '');
  if (!projectId || !chapterId) redirect('/');

  const db = getDb();
  const context = buildOutlineContext(db, projectId);
  if (!context) redirect('/');

  const position = context.chapterNodes.findIndex((n) => n.id === chapterId);
  const node = context.chapterNodes[position];
  const chapter = context.chapters[position];
  if (!node || !chapter) redirect(notice(projectId, '章节不存在'));

  const payload = (node.payload ?? {}) as Record<string, unknown>;
  const manuscript = (payload.manuscript ?? {}) as Record<string, unknown>;
  const draftText = typeof manuscript.text === 'string' ? manuscript.text : '';
  if (!draftText.trim()) redirect(notice(projectId, '这一章还没有正文，先生成正文'));

  const config = loadAiConfig();
  if (!config.apiKey) redirect(notice(projectId, '未配置 DEEPSEEK_API_KEY，无法审校'));

  const estimate = estimateCostMicros(
    [{ role: 'user', content: draftText }],
    2_000,
    config,
  );

  try {
    assertBudget(db, projectId, BUDGET_PER_OUTLINE_MICROS, estimate);
  } catch (error) {
    redirect(notice(projectId, error instanceof Error ? error.message : '超出预算'));
  }

  const styleEntity = listBibleEntities(db, projectId, 'style')[0];
  const styleSample =
    typeof styleEntity?.payload === 'object' && styleEntity.payload
      ? String((styleEntity.payload as Record<string, unknown>).detail ?? '')
      : '';

  const gateway = createGateway({
    config,
    transport: createDeepSeekTransport(config),
    db,
    projectId,
  });

  let result;
  try {
    result = await generateReview(gateway.complete, {
      chapterIndex: chapter.index,
      draftText,
      styleSample,
    });
  } catch (error) {
    redirect(notice(projectId, `审校失败：${error instanceof Error ? error.message : String(error)}`));
  }

  if (!result.value) {
    const why = result.issues.map((issue) => issue.message).join('；') || '模型没有给出可用意见';
    redirect(notice(projectId, `审校失败：${why}`));
  }

  const saved = replaceReviewFindings(db, projectId, chapterId, result.value);
  revalidatePath(basePath(projectId));
  redirect(notice(projectId, saved.length ? `得到 ${saved.length} 条意见` : '没有发现问题'));
}

export async function resolveFindingAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get('projectId') ?? '');
  const findingId = String(formData.get('findingId') ?? '');
  const status = String(formData.get('status') ?? '');
  if (!projectId || !findingId) redirect('/');
  if (status !== 'fixed' && status !== 'ignored' && status !== 'open') {
    redirect(notice(projectId, '状态不合法'));
  }

  setReviewStatus(getDb(), findingId, status);
  revalidatePath(basePath(projectId));
  redirect(basePath(projectId));
}

/** 状态回写：抽本章结束时的世界状态，并与圣经核对 */
export async function updateLedgerAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get('projectId') ?? '');
  const chapterId = String(formData.get('chapterId') ?? '');
  if (!projectId || !chapterId) redirect('/');

  const db = getDb();
  const context = buildOutlineContext(db, projectId);
  if (!context) redirect('/');

  const position = context.chapterNodes.findIndex((n) => n.id === chapterId);
  const node = context.chapterNodes[position];
  const chapter = context.chapters[position];
  if (!node || !chapter) redirect(notice(projectId, '章节不存在'));

  const payload = (node.payload ?? {}) as Record<string, unknown>;
  const manuscript = (payload.manuscript ?? {}) as Record<string, unknown>;
  const draftText = typeof manuscript.text === 'string' ? manuscript.text : '';
  if (!draftText.trim()) redirect(notice(projectId, '这一章还没有正文，先生成正文'));

  const config = loadAiConfig();
  if (!config.apiKey) redirect(notice(projectId, '未配置 DEEPSEEK_API_KEY，无法回写状态'));

  const estimate = estimateCostMicros(
    [{ role: 'user', content: draftText }],
    1_500,
    config,
  );

  try {
    assertBudget(db, projectId, BUDGET_PER_OUTLINE_MICROS, estimate);
  } catch (error) {
    redirect(notice(projectId, error instanceof Error ? error.message : '超出预算'));
  }

  const gateway = createGateway({
    config,
    transport: createDeepSeekTransport(config),
    db,
    projectId,
  });

  let result;
  try {
    result = await generateLedger(gateway.complete, {
      chapterIndex: chapter.index,
      draftText,
      knownCharacters: context.characters.map((c) => c.name),
    });
  } catch (error) {
    redirect(notice(projectId, `状态回写失败：${error instanceof Error ? error.message : String(error)}`));
  }

  if (!result.value) {
    const why = result.issues.map((issue) => issue.message).join('；') || '模型没有给出可用状态';
    redirect(notice(projectId, `状态回写失败：${why}`));
  }

  const saved = replaceLedger(db, projectId, chapterId, result.value);
  if (!saved) redirect(notice(projectId, '状态结构不合法，未写入'));

  recordChange(db, {
    projectId,
    entityType: 'outline.chapter',
    entityId: chapterId,
    source: 'agent',
    before: { ledger: null },
    after: { ledger: summarizeLedger(result.value) },
    note: '状态回写',
  });

  revalidatePath(basePath(projectId));
  redirect(notice(projectId, `已记录 ${result.value.entries.length} 个角色的状态`));
}

/** 锁定 / 解锁：解锁必须带 confirm=yes，界面上是二次确认 */
export async function toggleLockAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get('projectId') ?? '');
  const chapterId = String(formData.get('chapterId') ?? '');
  const intent = String(formData.get('intent') ?? '');
  if (!projectId || !chapterId) redirect('/');

  const db = getDb();
  const node = getOutlineNode(db, chapterId);
  if (!node) redirect(notice(projectId, '章节不存在'));

  if (intent === 'lock') {
    updateOutlineNode(db, chapterId, { status: 'locked' });
    recordChange(db, {
      projectId,
      entityType: 'outline.chapter',
      entityId: chapterId,
      source: 'human',
      before: { status: node.status },
      after: { status: 'locked' },
      note: '锁定',
    });
    revalidatePath(basePath(projectId));
    redirect(notice(projectId, '已锁定'));
  }

  if (intent !== 'unlock') redirect(notice(projectId, '未知操作'));
  if (!canUnlock(node)) redirect(notice(projectId, '这一章没有锁定'));
  if (String(formData.get('confirm') ?? '') !== 'yes') {
    redirect(notice(projectId, '解锁需要二次确认'));
  }

  updateOutlineNode(db, chapterId, { status: 'checked' });
  recordChange(db, {
    projectId,
    entityType: 'outline.chapter',
    entityId: chapterId,
    source: 'human',
    before: { status: 'locked' },
    after: { status: 'checked' },
    note: '解锁',
  });
  revalidatePath(basePath(projectId));
  redirect(notice(projectId, '已解锁'));
}
