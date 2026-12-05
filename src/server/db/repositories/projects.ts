import { desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import type { AppDb } from '../client';
import { projects, type NewProject, type Project } from '../schema';

export type CreateProjectInput = Pick<NewProject, 'title'> &
  Partial<Pick<NewProject, 'profile' | 'genre' | 'targetWords'>>;

export function listProjects(db: AppDb): Project[] {
  return db
    .select()
    .from(projects)
    .where(isNull(projects.deletedAt))
    .orderBy(desc(projects.updatedAt))
    .all();
}

export function getProject(db: AppDb, id: string): Project | undefined {
  return db
    .select()
    .from(projects)
    .where(sql`${projects.id} = ${id} and ${projects.deletedAt} is null`)
    .get();
}

/** 连回收站里的也算：备份、彻底删除这类操作需要碰已删除的项目 */
export function getProjectAnyState(db: AppDb, id: string): Project | undefined {
  return db.select().from(projects).where(eq(projects.id, id)).get();
}

export function createProject(db: AppDb, input: CreateProjectInput): Project {
  return db.insert(projects).values(input).returning().get();
}

export function updateProject(
  db: AppDb,
  id: string,
  patch: Partial<Pick<NewProject, 'title' | 'profile' | 'genre' | 'targetWords'>>,
): Project | undefined {
  return db
    .update(projects)
    .set({
      ...patch,
      version: sql`${projects.version} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(projects.id, id))
    .returning()
    .get();
}

/** 软删除：不物理删，列表里隐藏（DAT-03） */
export function softDeleteProject(db: AppDb, id: string): void {
  db.update(projects)
    .set({
      deletedAt: new Date(),
      version: sql`${projects.version} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(projects.id, id))
    .run();
}

/** 回收站：已软删除的项目，最近删的在前 */
export function listDeletedProjects(db: AppDb): Project[] {
  return db
    .select()
    .from(projects)
    .where(isNotNull(projects.deletedAt))
    .orderBy(desc(projects.deletedAt))
    .all();
}

/** 从回收站恢复：把 deleted_at 清空即可，子记录一条都没动过 */
export function restoreProjectRow(db: AppDb, id: string): void {
  db.update(projects)
    .set({
      deletedAt: null,
      version: sql`${projects.version} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(projects.id, id))
    .run();
}
