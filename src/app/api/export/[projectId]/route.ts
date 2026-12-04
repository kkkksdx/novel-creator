import { getDb } from '@/server/db/client';
import { buildExportInput } from '@/server/export/assemble';
import { safeFileName, toMarkdown } from '@/server/export/markdown';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ projectId: string }> },
): Promise<Response> {
  const { projectId } = await params;
  const input = buildExportInput(getDb(), projectId);
  if (!input) return new Response('项目不存在', { status: 404 });

  const markdown = toMarkdown(input);

  return new Response(markdown, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(safeFileName(input.project.title))}`,
      'Cache-Control': 'no-store',
    },
  });
}
