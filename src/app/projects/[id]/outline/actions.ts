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
import { setReviewStatus } from '@/server/db/repositories/review-findings';
import { recordChange } from '@/server/revisions/record';
import { canUnlock, generationBlocked } from '@/server/outline/lock';

const basePath = (projectId: string) => `/projects/${projectId}/outline`;
const fail = (projectId: string, message: string) =>
  `${basePath(projectId)}?error=${encodeURIComponent(message)}`;
const notice = (projectId: string, message: string) =>
  `${basePath(projectId)}?msg=${encodeURIComponent(message)}`;

/** 写操作前置校验：锁定章节一律拒绝 */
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
