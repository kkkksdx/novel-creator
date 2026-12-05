import type { AppDb } from '@/server/db/client';
import { listBeats, toBeat } from '@/server/db/repositories/beats';
import { listBibleEntities } from '@/server/db/repositories/bible';
import { listReviewFindings } from '@/server/db/repositories/review-findings';
import { buildOutlineContext } from '@/server/outline/context';
import type { ExportBibleEntry, ExportInput } from './markdown';

const entries = (rows: Array<{ name: string; payload: unknown }>): ExportBibleEntry[] =>
  rows.map((row) => ({
    name: row.name,
    payload: (row.payload ?? {}) as Record<string, unknown>,
  }));

/**
 * 把一本书装配成导出所需的形状：导出接口与删除前的自动备份共用，
 * 避免两处各拼一份、哪天字段变了只改了一边。
 */
export function buildExportInput(
  db: AppDb,
  projectId: string,
  options: { includeDeleted?: boolean } = {},
): ExportInput | null {
  const context = buildOutlineContext(db, projectId, options);
  if (!context) return null;

  const chapters = context.chapterNodes.map((node, index) => {
    const chapter = context.chapters[index]!;
    const payload = (node.payload ?? {}) as Record<string, unknown>;
    const manuscript = (payload.manuscript ?? {}) as Record<string, unknown>;

    return {
      chapter,
      beats: listBeats(db, node.id)
        .map(toBeat)
        .filter((beat): beat is NonNullable<typeof beat> => beat !== null),
      manuscript: typeof manuscript.text === 'string' ? manuscript.text : '',
      findings: listReviewFindings(db, node.id)
        .filter((row) => row.status === 'open')
        .map((row) => ({
          category: row.category,
          severity: row.severity,
          issue: row.issue,
          quote: row.quote,
        })),
    };
  });

  return {
    project: context.project,
    premise: context.premise,
    characters: entries(listBibleEntities(db, projectId, 'character')),
    world: entries(listBibleEntities(db, projectId, 'world')),
    glossary: entries(listBibleEntities(db, projectId, 'glossary')),
    style: entries(listBibleEntities(db, projectId, 'style')),
    chapters,
  };
}
