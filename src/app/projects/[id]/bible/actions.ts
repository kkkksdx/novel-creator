'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getDb } from '@/server/db/client';
import {
  createBibleEntity,
  softDeleteBibleEntity,
  updateBibleEntity,
} from '@/server/db/repositories/bible';
import { appendRevision } from '@/server/db/repositories/revisions';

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
  const entity = createBibleEntity(db, { projectId, kind, name, payload: readPayload(kind, formData) });
  appendRevision(db, {
    projectId,
    entityType: `bible.${kind}`,
    entityId: entity.id,
    source: 'human',
    diff: { created: name },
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

  updateBibleEntity(getDb(), id, { name, payload: readPayload(kind, formData) });
  revalidatePath(basePath(projectId));
  redirect(basePath(projectId));
}

export async function deleteEntityAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get('projectId') ?? '');
  const id = String(formData.get('id') ?? '');
  if (!projectId || !id) redirect('/');

  softDeleteBibleEntity(getDb(), id);
  revalidatePath(basePath(projectId));
  redirect(basePath(projectId));
}
