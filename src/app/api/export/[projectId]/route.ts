import { getDb } from '@/server/db/client';
import { buildOutlineContext } from '@/server/outline/context';
import { listBibleEntities } from '@/server/db/repositories/bible';
import { listBeats, toBeat } from '@/server/db/repositories/beats';
import { listReviewFindings } from '@/server/db/repositories/review-findings';
import { safeFileName, toMarkdown, type ExportBibleEntry } from '@/server/export/markdown';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const entries = (rows: Array<{ name: string; payload: unknown }>): ExportBibleEntry[] =>
  rows.map((row) => ({
    name: row.name,
    payload: (row.payload ?? {}) as Record<string, unknown>,
  }));

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ projectId: string }> },
): Promise<Response> {
  const { projectId } = await params;
  const db = getDb();

  const context = buildOutlineContext(db, projectId);
  if (!context) return new Response('项目不存在', { status: 404 });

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

  const markdown = toMarkdown({
    project: context.project,
    premise: context.premise,
    characters: entries(listBibleEntities(db, projectId, 'character')),
    world: entries(listBibleEntities(db, projectId, 'world')),
    glossary: entries(listBibleEntities(db, projectId, 'glossary')),
    style: entries(listBibleEntities(db, projectId, 'style')),
    chapters,
  });

  return new Response(markdown, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(safeFileName(context.project.title))}`,
      'Cache-Control': 'no-store',
    },
  });
}
