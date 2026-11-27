'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getDb } from '@/server/db/client';
import { getRevision } from '@/server/db/repositories/revisions';
import { rollbackRevision } from '@/server/revisions/rollback';

export async function rollbackAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get('projectId') ?? '');
  const revisionId = String(formData.get('revisionId') ?? '');
  if (!projectId || !revisionId) redirect('/');

  const db = getDb();
  const revision = getRevision(db, revisionId);
  const message = revision ? rollbackRevision(db, revision).message : '记录不存在';

  revalidatePath(`/projects/${projectId}/history`);
  revalidatePath(`/projects/${projectId}/outline`);
  revalidatePath(`/projects/${projectId}/bible`);
  redirect(`/projects/${projectId}/history?msg=${encodeURIComponent(message)}`);
}
