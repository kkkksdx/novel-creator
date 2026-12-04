import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import type { AppDb } from '@/server/db/client';
import { revisions, bibleEntities } from '@/server/db/schema';
import {
  getProject,
  listDeletedProjects,
  restoreProjectRow,
  softDeleteProject,
} from '@/server/db/repositories/projects';
import { listOutlineNodes } from '@/server/db/repositories/outline';
import { buildExportInput } from '@/server/export/assemble';
import { safeFileName, toMarkdown } from '@/server/export/markdown';
import { countWords } from '@/lib/manuscript';
import { recordChange } from '@/server/revisions/record';
import { logError, logger } from '@/server/logging/logger';

export const DEFAULT_BACKUP_DIR = './data/backups';

export interface ProjectImpact {
  chapters: number;
  words: number;
  bibleEntries: number;
  revisions: number;
}

/** 删除前要摆给作者看的东西：删掉会带走多少 */
export function projectImpact(db: AppDb, projectId: string): ProjectImpact {
  const chapterNodes = listOutlineNodes(db, projectId, 'chapter');

  let words = 0;
  for (const node of chapterNodes) {
    const payload = (node.payload ?? {}) as Record<string, unknown>;
    const manuscript = (payload.manuscript ?? {}) as Record<string, unknown>;
    const text = typeof manuscript.text === 'string' ? manuscript.text : '';
    words += countWords(text);
  }

  const revisionCount = db
    .select({ id: revisions.id })
    .from(revisions)
    .where(eq(revisions.projectId, projectId))
    .all().length;

  const bibleCount = db
    .select({ id: bibleEntities.id })
    .from(bibleEntities)
    .where(eq(bibleEntities.projectId, projectId))
    .all().length;

  return {
    chapters: chapterNodes.length,
    words,
    bibleEntries: bibleCount,
    revisions: revisionCount,
  };
}

export interface BackupResult {
  path: string;
  bytes: number;
}

function stamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

/** 删除前把整本导出成 Markdown 落盘；失败就抛出去，让调用方终止删除 */
export function writeProjectBackup(
  db: AppDb,
  projectId: string,
  options: { dir?: string; now?: Date } = {},
): BackupResult {
  const input = buildExportInput(db, projectId);
  if (!input) throw new Error('项目不存在，无法备份');

  const markdown = toMarkdown(input);
  const dir = options.dir ?? DEFAULT_BACKUP_DIR;
  const name = safeFileName(input.project.title).replace(/\.md$/, '');
  const path = join(dir, `${name}-${stamp(options.now ?? new Date())}.md`);

  mkdirSync(dir, { recursive: true });
  writeFileSync(path, markdown, 'utf8');

  return { path, bytes: Buffer.byteLength(markdown, 'utf8') };
}

export interface DeleteProjectResult {
  ok: boolean;
  message: string;
  backupPath?: string;
}

/**
 * 删除项目：核对书名 → 先备份 → 再软删除。
 * 任何一步不成立都不删（`DAT-07`：破坏性操作必须先备份并二次确认）。
 */
export function deleteProject(
  db: AppDb,
  projectId: string,
  options: { expectedTitle: string; backupDir?: string; now?: Date },
): DeleteProjectResult {
  const project = getProject(db, projectId);
  if (!project) return { ok: false, message: '项目不存在或已删除' };

  if (options.expectedTitle.trim() !== project.title) {
    return { ok: false, message: '书名不一致，已取消删除' };
  }

  let backup: BackupResult;
  try {
    backup = writeProjectBackup(db, projectId, { dir: options.backupDir, now: options.now });
  } catch (error) {
    logError('project.delete.backup-failed', error, { projectId, title: project.title });
    return {
      ok: false,
      message: `备份失败，已取消删除：${error instanceof Error ? error.message : String(error)}`,
    };
  }

  const impact = projectImpact(db, projectId);
  softDeleteProject(db, projectId);

  recordChange(db, {
    projectId,
    entityType: 'project',
    entityId: projectId,
    source: 'human',
    before: { title: project.title, profile: project.profile, genre: project.genre },
    after: { deleted: true, backupPath: backup.path },
    note: '删除项目',
  });

  logger.info('project.deleted', {
    projectId,
    title: project.title,
    chapters: impact.chapters,
    words: impact.words,
    backupPath: backup.path,
  });

  return { ok: true, message: `已删除《${project.title}》，备份在 ${backup.path}`, backupPath: backup.path };
}

export interface RestoreProjectResult {
  ok: boolean;
  message: string;
}

export function restoreProject(db: AppDb, projectId: string): RestoreProjectResult {
  const row = listDeletedProjects(db).find((item) => item.id === projectId);
  if (!row) return { ok: false, message: '回收站里没有这个项目' };

  restoreProjectRow(db, projectId);

  recordChange(db, {
    projectId,
    entityType: 'project',
    entityId: projectId,
    source: 'human',
    before: { deleted: true },
    after: { deleted: false },
    note: '恢复项目',
  });

  logger.info('project.restored', { projectId, title: row.title });

  return { ok: true, message: `已恢复《${row.title}》` };
}
