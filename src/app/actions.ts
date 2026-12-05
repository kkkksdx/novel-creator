'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getDb } from '@/server/db/client';
import { createProject } from '@/server/db/repositories/projects';
import { createOutlineNode } from '@/server/db/repositories/outline';
import { recordChange } from '@/server/revisions/record';
import { deleteProject, purgeProject, restoreProject } from '@/server/projects/lifecycle';

const SeedForm = z.object({
  title: z.string().trim().min(1, '书名不能为空').max(60, '书名太长'),
  profile: z.enum(['webnovel', 'literary']),
  genre: z.string().trim().max(40).default(''),
  logline: z.string().trim().max(120).default(''),
  protagonistWant: z.string().trim().max(200).default(''),
  mainObstacle: z.string().trim().max(200).default(''),
  templateId: z.string().trim().max(60).default(''),
});

export type SeedActionState = { error?: string };

/**
 * 新建项目：只落「草稿」，不做完整 Premise 校验。
 * 草稿允许字段不全（DAT-04 的候选态），锁定前才跑 zod 与规则。
 */
export async function createProjectAction(
  _prev: SeedActionState,
  formData: FormData,
): Promise<SeedActionState> {
  const parsed = SeedForm.safeParse({
    title: formData.get('title'),
    profile: formData.get('profile'),
    genre: formData.get('genre') ?? '',
    logline: formData.get('logline') ?? '',
    protagonistWant: formData.get('protagonistWant') ?? '',
    mainObstacle: formData.get('mainObstacle') ?? '',
    templateId: formData.get('templateId') ?? '',
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? '表单不合法' };
  }

  const input = parsed.data;
  const db = getDb();

  const project = createProject(db, {
    title: input.title,
    profile: input.profile,
    genre: input.genre,
    targetWords: input.profile === 'webnovel' ? 300_000 : 120_000,
  });

  createOutlineNode(db, {
    projectId: project.id,
    level: 'premise',
    sortIndex: 0,
    payload: {
      genre: input.genre,
      logline: input.logline,
      protagonistWant: input.protagonistWant,
      mainObstacle: input.mainObstacle,
      templateId: input.templateId || null,
      draft: true,
    },
  });

  recordChange(db, {
    projectId: project.id,
    entityType: 'project',
    entityId: project.id,
    source: 'human',
    before: null,
    after: { title: project.title, profile: project.profile, genre: project.genre },
  });

  revalidatePath('/');
  redirect(`/projects/${project.id}`);
}

/** 删除项目：书名对不上就拒绝；删除前先备份（见 lifecycle.deleteProject） */
export async function deleteProjectAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get('projectId') ?? '');
  const title = String(formData.get('title') ?? '');
  if (!projectId) redirect('/');

  const result = deleteProject(getDb(), projectId, { expectedTitle: title });
  if (!result.ok) {
    redirect(`/projects/${projectId}?error=${encodeURIComponent(result.message)}`);
  }

  revalidatePath('/');
  revalidatePath(`/projects/${projectId}`);
  redirect(`/?msg=${encodeURIComponent(result.message)}`);
}

/** 从回收站恢复：只清 deleted_at，子记录原样保留 */
export async function restoreProjectAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get('projectId') ?? '');
  if (!projectId) redirect('/');

  const result = restoreProject(getDb(), projectId);
  revalidatePath('/');
  revalidatePath(`/projects/${projectId}`);
  redirect(`/?msg=${encodeURIComponent(result.message)}`);
}

/** 彻底删除：物理清空，不可恢复；仍要先备份一次 */
export async function purgeProjectAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get('projectId') ?? '');
  const title = String(formData.get('title') ?? '');
  if (!projectId) redirect('/');

  const result = purgeProject(getDb(), projectId, { expectedTitle: title });
  if (!result.ok) redirect(`/?error=${encodeURIComponent(result.message)}`);

  revalidatePath('/');
  redirect(`/?msg=${encodeURIComponent(result.message)}`);
}
