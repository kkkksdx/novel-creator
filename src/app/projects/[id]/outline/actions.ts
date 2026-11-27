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

const basePath = (projectId: string) => `/projects/${projectId}/outline`;
const fail = (projectId: string, message: string) =>
  `${basePath(projectId)}?error=${encodeURIComponent(message)}`;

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
