'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getDb } from '@/server/db/client';
import {
  createBibleEntity,
  getBibleEntity,
  softDeleteBibleEntity,
  updateBibleEntity,
} from '@/server/db/repositories/bible';
import { recordChange } from '@/server/revisions/record';
import { indexAllChapters } from '@/server/retrieval/indexer';

const KINDS = ['character', 'world', 'glossary', 'style'] as const;
type Kind = (typeof KINDS)[number];

const basePath = (projectId: string) => `/projects/${projectId}/bible`;
const fail = (projectId: string, message: string) =>
  `${basePath(projectId)}?error=${encodeURIComponent(message)}`;

function parseKind(value: FormDataEntryValue | null): Kind | null {
  return typeof value === 'string' && (KINDS as readonly string[]).includes(value)
    ? (value as Kind)
    : null;
}

function readPayload(kind: Kind, formData: FormData): Record<string, unknown> {
  const text = (key: string) => String(formData.get(key) ?? '').trim();

  if (kind === 'character') {
    const role = text('role');
    return {
      role: role === 'protagonist' || role === 'antagonist' ? role : 'supporting',
      want: text('want'),
      need: text('need'),
      flaw: text('flaw'),
    };
  }
  return { detail: text('detail') };
}

export async function createEntityAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get('projectId') ?? '');
  const kind = parseKind(formData.get('kind'));
  const name = String(formData.get('name') ?? '').trim();

  if (!projectId || !kind) redirect('/');
  if (!name) redirect(fail(projectId, '名称不能为空'));

  const db = getDb();
  const payload = readPayload(kind, formData);
  const entity = createBibleEntity(db, { projectId, kind, name, payload });

  recordChange(db, {
    projectId,
    entityType: `bible.${kind}`,
    entityId: entity.id,
    source: 'human',
    before: null,
    after: { name, payload },
  });

  revalidatePath(basePath(projectId));
  redirect(basePath(projectId));
}

export async function updateEntityAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get('projectId') ?? '');
  const id = String(formData.get('id') ?? '');
  const kind = parseKind(formData.get('kind'));
  const name = String(formData.get('name') ?? '').trim();

  if (!projectId || !id || !kind) redirect('/');
  if (!name) redirect(fail(projectId, '名称不能为空'));

  const db = getDb();
  const existing = getBibleEntity(db, id);
  if (!existing) redirect(fail(projectId, '条目不存在'));

  const payload = readPayload(kind, formData);
  updateBibleEntity(db, id, { name, payload });

  recordChange(db, {
    projectId,
    entityType: `bible.${kind}`,
    entityId: id,
    source: 'human',
    before: { name: existing.name, payload: existing.payload },
    after: { name, payload },
  });

  revalidatePath(basePath(projectId));
  redirect(basePath(projectId));
}

export async function deleteEntityAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get('projectId') ?? '');
  const id = String(formData.get('id') ?? '');
  if (!projectId || !id) redirect('/');

  const db = getDb();
  const existing = getBibleEntity(db, id);
  softDeleteBibleEntity(db, id);

  if (existing) {
    recordChange(db, {
      projectId,
      entityType: `bible.${existing.kind}`,
      entityId: id,
      source: 'human',
      before: { name: existing.name, payload: existing.payload },
      after: null,
      note: '删除',
    });
  }

  revalidatePath(basePath(projectId));
  redirect(basePath(projectId));
}

/** 重建索引：把已写正文的章节切片入向量库，供影响面分析使用 */
export async function reindexAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get('projectId') ?? '');
  const entityId = String(formData.get('entityId') ?? '');
  if (!projectId || !entityId) redirect('/');

  const results = await indexAllChapters(getDb(), projectId);

  revalidatePath(`/projects/${projectId}/bible/${entityId}`);
  redirect(`/projects/${projectId}/bible/${entityId}?reindexed=${results.length}`);
}
