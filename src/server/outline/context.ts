import type { AppDb } from '@/server/db/client';
import type { Project } from '@/server/db/schema';
import { getProject, getProjectAnyState } from '@/server/db/repositories/projects';
import { listOutlineNodes } from '@/server/db/repositories/outline';
import { listBibleEntities } from '@/server/db/repositories/bible';
import { listForeshadows } from '@/server/db/repositories/foreshadows';
import type { Arc, Chapter, Foreshadow, Premise } from '@/domain/schema';
import { Arc as ArcSchema } from '@/domain/schema';
import type { BibleCharacterView } from '@/domain/rules';
import { toChapter, toCharacters, toPremise } from './view';

export interface OutlineContextData {
  project: Project;
  premise: Premise | null;
  arc: Arc | null;
  chapters: Chapter[];
  chapterNodes: ReturnType<typeof listOutlineNodes>;
  characters: BibleCharacterView[];
  glossary: string[];
  foreshadows: Foreshadow[];
}

/** 页面与修复动作共用同一套装配，避免两处口径不一致 */
export function buildOutlineContext(
  db: AppDb,
  projectId: string,
  options: { includeDeleted?: boolean } = {},
): OutlineContextData | null {
  // 回收站里的项目也要能装配：删除前的备份、彻底删除前的最后一次备份都走这里
  const project = options.includeDeleted
    ? getProjectAnyState(db, projectId)
    : getProject(db, projectId);
  if (!project) return null;

  const premiseNode = listOutlineNodes(db, project.id, 'premise')[0];
  const arcNode = listOutlineNodes(db, project.id, 'arc')[0];
  const chapterNodes = listOutlineNodes(db, project.id, 'chapter');

  const arcParsed = arcNode ? ArcSchema.safeParse(arcNode.payload) : null;

  const chapterIndexByNode = new Map(chapterNodes.map((node, i) => [node.id, i + 1]));

  return {
    project,
    premise: toPremise(premiseNode, project),
    arc: arcParsed?.success ? arcParsed.data : null,
    chapters: chapterNodes.map((node, i) => toChapter(node, i + 1)),
    chapterNodes,
    characters: toCharacters(listBibleEntities(db, project.id, 'character')),
    glossary: listBibleEntities(db, project.id, 'glossary').map((e) => e.name),
    // 只纳入能定位到具体章节的伏笔，定位不到的不猜
    foreshadows: listForeshadows(db, project.id).flatMap((row) => {
      const setupChapter = chapterIndexByNode.get(row.setupNodeId);
      if (setupChapter === undefined) return [];
      const payoffChapter = row.payoffNodeId ? chapterIndexByNode.get(row.payoffNodeId) ?? null : null;
      return [
        {
          id: row.id,
          name: row.name,
          setupChapter,
          payoffChapter,
          status: row.status === 'abandoned' ? 'abandoned' : row.status === 'paid' ? 'paid' : 'open',
          note: row.note,
        },
      ];
    }),
  };
}
