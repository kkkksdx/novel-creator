import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/server/db/client';
import { getProject } from '@/server/db/repositories/projects';
import { listTraces, summarizeTraces } from '@/server/db/repositories/traces';
import { Shortcuts } from '@/components/shortcuts';

export const dynamic = 'force-dynamic';

const yuan = (micros: number) => `￥${(micros / 1_000_000).toFixed(4)}`;

const ROLE_LABEL: Record<string, string> = {
  architect: '策划',
  outliner: '大纲',
  writer: '执笔',
  critic: '审校',
  continuity: '连续性',
};

export default async function CostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const project = getProject(db, id);
  if (!project) notFound();

  const summary = summarizeTraces(db, project.id);
  const traces = listTraces(db, project.id, 50);
  const avgPerCall = summary.calls ? summary.costMicros / summary.calls : 0;

  return (
    <main className="mx-auto max-w-4xl px-6 py-12">
      <Link href={`/projects/${project.id}`} className="text-xs text-neutral-500 hover:text-neutral-300">
        ← {project.title}
      </Link>

      <h1 className="mt-4 text-xl font-semibold">成本面板</h1>
      <p className="mt-1 text-sm text-neutral-500">
        每次模型调用都落一条记录。流式正文没有官方 usage，按字数估算，标了「估」。
      </p>

      <section className="mt-6 grid grid-cols-4 gap-3">
        {[
          { label: '累计花费', value: yuan(summary.costMicros) },
          { label: '调用次数', value: String(summary.calls) },
          { label: '单次均价', value: yuan(avgPerCall) },
          { label: '失败次数', value: String(summary.failures) },
        ].map((item) => (
          <div key={item.label} className="rounded-lg border border-neutral-800 p-3">
            <p className="text-xs text-neutral-500">{item.label}</p>
            <p className="mt-1 text-lg text-neutral-200">{item.value}</p>
          </div>
        ))}
      </section>

      <section className="mt-6">
        <h2 className="text-sm font-medium text-neutral-300">按角色</h2>
        {summary.byRole.length === 0 ? (
          <p className="mt-2 text-sm text-neutral-500">还没有调用记录。</p>
        ) : (
          <table className="mt-2 w-full text-xs">
            <thead>
              <tr className="text-left text-neutral-500">
                <th className="pb-1 font-normal">角色</th>
                <th className="pb-1 font-normal">次数</th>
                <th className="pb-1 font-normal">输入 token</th>
                <th className="pb-1 font-normal">输出 token</th>
                <th className="pb-1 font-normal">花费</th>
              </tr>
            </thead>
            <tbody>
              {summary.byRole.map((row) => (
                <tr key={row.role} className="border-t border-neutral-900">
                  <td className="py-1 text-neutral-300">{ROLE_LABEL[row.role] ?? row.role}</td>
                  <td className="py-1 text-neutral-400">{row.calls}</td>
                  <td className="py-1 text-neutral-400">{row.tokensIn.toLocaleString('zh-CN')}</td>
                  <td className="py-1 text-neutral-400">{row.tokensOut.toLocaleString('zh-CN')}</td>
                  <td className="py-1 text-neutral-300">{yuan(row.costMicros)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="mt-8">
        <h2 className="text-sm font-medium text-neutral-300">最近调用</h2>
        {traces.length === 0 ? (
          <p className="mt-2 text-sm text-neutral-500">还没有调用记录。</p>
        ) : (
          <ul className="mt-2 space-y-1">
            {traces.map((trace) => (
              <li
                key={trace.id}
                className="flex items-center gap-3 rounded border border-neutral-900 px-3 py-1.5 text-xs"
              >
                <span className="w-32 shrink-0 text-neutral-600">
                  {new Date(trace.createdAt).toLocaleString('zh-CN')}
                </span>
                <span className="w-16 shrink-0 text-neutral-400">
                  {ROLE_LABEL[trace.role] ?? trace.role}
                </span>
                <span className="w-12 shrink-0 text-neutral-600">{trace.ok ? '成功' : '失败'}</span>
                <span className="flex-1 truncate text-neutral-500">
                  {trace.tokensIn.toLocaleString('zh-CN')} in /{' '}
                  {trace.tokensOut.toLocaleString('zh-CN')} out · {trace.durationMs}ms
                </span>
                <span className="shrink-0 text-neutral-300">{yuan(trace.costMicros)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Shortcuts projectId={project.id} />
    </main>
  );
}
