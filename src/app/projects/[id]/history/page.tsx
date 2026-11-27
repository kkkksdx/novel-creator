import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/server/db/client';
import { getProject } from '@/server/db/repositories/projects';
import { listProjectRevisions } from '@/server/db/repositories/revisions';
import { listBibleEntities } from '@/server/db/repositories/bible';
import { listOutlineNodes } from '@/server/db/repositories/outline';
import { diffEntries, readSnapshot } from '@/server/revisions/record';
import { rollbackAction } from './actions';
import { Shortcuts } from '@/components/shortcuts';

export const dynamic = 'force-dynamic';

const TYPE_LABEL: Record<string, string> = {
  project: '项目',
  'bible.character': '人物',
  'bible.world': '世界观',
  'bible.glossary': '术语',
  'bible.style': '文风',
  'outline.chapter': '章节',
};

const SOURCE_LABEL: Record<string, string> = {
  human: '人工',
  agent: 'Agent',
  system: '系统',
};

export default async function HistoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ msg?: string }>;
}) {
  const { id } = await params;
  const { msg } = await searchParams;
  const db = getDb();
  const project = getProject(db, id);
  if (!project) notFound();

  const revisions = listProjectRevisions(db, project.id);

  const nameById = new Map<string, string>();
  for (const entity of listBibleEntities(db, project.id)) nameById.set(entity.id, entity.name);
  for (const node of listOutlineNodes(db, project.id, 'chapter')) {
    const payload = (node.payload ?? {}) as Record<string, unknown>;
    nameById.set(node.id, typeof payload.title === 'string' ? payload.title : '未命名章节');
  }

  return (
    <main className="mx-auto max-w-4xl px-6 py-12">
      <Link href={`/projects/${project.id}`} className="text-xs text-neutral-500 hover:text-neutral-300">
        ← {project.title}
      </Link>

      <h1 className="mt-4 text-xl font-semibold">版本历史</h1>
      <p className="mt-1 text-sm text-neutral-500">
        每次修改都留前后快照。回滚不会删除历史，只会再记一条「回滚」。
      </p>

      {msg ? (
        <p className="mt-4 rounded-md border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-300">
          {msg}
        </p>
      ) : null}

      {revisions.length === 0 ? (
        <p className="mt-8 rounded-lg border border-dashed border-neutral-800 px-6 py-12 text-center text-sm text-neutral-500">
          还没有任何变更记录。
        </p>
      ) : (
        <ul className="mt-6 space-y-2">
          {revisions.map((revision) => {
            const snapshot = readSnapshot(revision);
            const entries = snapshot ? diffEntries(snapshot.before, snapshot.after) : [];
            const canRollback = Boolean(snapshot?.before);
            const label = TYPE_LABEL[revision.entityType] ?? revision.entityType;
            const name = nameById.get(revision.entityId) ?? revision.entityId.slice(0, 8);

            return (
              <li key={revision.id} className="rounded border border-neutral-800">
                <details>
                  <summary className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm">
                    <span className="w-32 shrink-0 text-xs text-neutral-500">
                      {new Date(revision.createdAt).toLocaleString('zh-CN')}
                    </span>
                    <span className="w-12 shrink-0 text-xs text-neutral-400">{label}</span>
                    <span className="flex-1 truncate">{name}</span>
                    <span className="shrink-0 rounded border border-neutral-700 px-1.5 text-[11px] text-neutral-500">
                      {SOURCE_LABEL[revision.source] ?? revision.source}
                    </span>
                    <span className="shrink-0 text-xs text-neutral-600">
                      {snapshot ? `${entries.length} 处改动` : '旧格式'}
                    </span>
                  </summary>

                  <div className="border-t border-neutral-800 p-3">
                    {snapshot ? (
                      entries.length ? (
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="text-left text-neutral-500">
                              <th className="w-28 pb-1 font-normal">字段</th>
                              <th className="pb-1 font-normal">原值</th>
                              <th className="pb-1 font-normal">新值</th>
                            </tr>
                          </thead>
                          <tbody>
                            {entries.map((entry) => (
                              <tr key={entry.key} className="align-top">
                                <td className="py-0.5 pr-2 text-neutral-500">{entry.key}</td>
                                <td className="py-0.5 pr-2 text-red-400/80">{entry.from}</td>
                                <td className="py-0.5 text-emerald-400/80">{entry.to}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ) : (
                        <p className="text-xs text-neutral-500">没有可展示的字段差异。</p>
                      )
                    ) : (
                      <p className="text-xs text-neutral-500">
                        这条记录产生于快照机制上线之前，只有操作痕迹，无法对比或回滚。
                      </p>
                    )}

                    {canRollback ? (
                      <form action={rollbackAction} className="mt-3">
                        <input type="hidden" name="projectId" value={project.id} />
                        <input type="hidden" name="revisionId" value={revision.id} />
                        <button
                          type="submit"
                          className="rounded border border-neutral-700 px-2 py-1 text-xs hover:border-neutral-500"
                        >
                          回滚到这次修改之前
                        </button>
                      </form>
                    ) : null}
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}

      <Shortcuts projectId={project.id} />
    </main>
  );
}
