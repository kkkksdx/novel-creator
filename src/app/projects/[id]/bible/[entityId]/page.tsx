import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/server/db/client';
import { getProject } from '@/server/db/repositories/projects';
import { getBibleEntity } from '@/server/db/repositories/bible';
import { analyzeImpact } from '@/server/retrieval/impact';
import { reindexAction } from '../actions';

export const dynamic = 'force-dynamic';

const VIA_LABEL = { keyword: '关键词', semantic: '语义', both: '双向' } as const;

export default async function ImpactPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; entityId: string }>;
  searchParams: Promise<{ reindexed?: string }>;
}) {
  const { id, entityId } = await params;
  const { reindexed } = await searchParams;

  const db = getDb();
  const project = getProject(db, id);
  const entity = getBibleEntity(db, entityId);
  if (!project || !entity) notFound();

  const payload = (entity.payload ?? {}) as Record<string, unknown>;
  const query = [entity.name, ...Object.values(payload).filter((v) => typeof v === 'string')]
    .join(' ')
    .trim();

  const report = await analyzeImpact(db, project.id, query);

  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <Link
        href={`/projects/${project.id}/bible`}
        className="text-xs text-neutral-500 hover:text-neutral-300"
      >
        ← 故事圣经
      </Link>

      <h1 className="mt-4 text-xl font-semibold">影响面：{entity.name}</h1>
      <p className="mt-1 text-sm text-neutral-500">
        改这条设定会影响下面这些章节。语义与关键词两路召回后按相关度排序。
      </p>

      {reindexed ? (
        <p className="mt-4 rounded-md border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-300">
          已重建 {reindexed} 个章节的索引
        </p>
      ) : null}

      <form action={reindexAction} className="mt-4">
        <input type="hidden" name="projectId" value={project.id} />
        <input type="hidden" name="entityId" value={entity.id} />
        <button
          type="submit"
          className="rounded border border-neutral-700 px-3 py-1.5 text-xs hover:border-neutral-500"
        >
          重建章节索引
        </button>
      </form>

      {report.unindexed > 0 ? (
        <p className="mt-3 text-xs text-amber-500/80">
          有 {report.unindexed} 个已写正文的章节还没建索引，结果可能不全。
        </p>
      ) : null}

      {report.hits.length === 0 ? (
        <p className="mt-8 rounded-lg border border-dashed border-neutral-800 px-6 py-12 text-center text-sm text-neutral-500">
          还没有章节受这条设定影响。先写正文并建立索引。
        </p>
      ) : (
        <ol className="mt-6 space-y-3">
          {report.hits.map((hit) => (
            <li key={hit.chapterNodeId} className="rounded border border-neutral-800 p-3">
              <div className="flex items-baseline justify-between">
                <Link
                  href={`/projects/${project.id}/outline`}
                  className="text-sm font-medium hover:text-neutral-300"
                >
                  第 {hit.chapterIndex} 章 · {hit.title}
                </Link>
                <span className="text-xs text-neutral-600">
                  {VIA_LABEL[hit.via]} · {hit.score.toFixed(4)}
                </span>
              </div>
              <p className="mt-1 text-xs text-neutral-500">…{hit.snippet}…</p>
            </li>
          ))}
        </ol>
      )}
    </main>
  );
}
