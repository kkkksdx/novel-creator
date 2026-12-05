import Link from 'next/link';
import { getDb } from '@/server/db/client';
import { listDeletedProjects, listProjects } from '@/server/db/repositories/projects';
import { purgeProjectAction, restoreProjectAction } from '@/app/actions';

export const dynamic = 'force-dynamic';

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ msg?: string; error?: string }>;
}) {
  const { msg, error } = await searchParams;
  const db = getDb();
  const projects = listProjects(db);
  const deleted = listDeletedProjects(db);

  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <header className="flex items-baseline justify-between">
        <div>
          <h1 className="text-xl font-semibold">Novel Creator</h1>
          <p className="mt-1 text-sm text-neutral-500">结构化的故事圣经与大纲，Agent 执行，作者决定。</p>
        </div>
        <div className="flex items-center gap-4">
          <Link href="/settings" className="text-xs text-neutral-500 hover:text-neutral-300">
            设置
          </Link>
          <Link href="/logs" className="text-xs text-neutral-500 hover:text-neutral-300">
            日志
          </Link>
          <a
            href="/intro.html"
            target="_blank"
            rel="noreferrer"
            className="text-xs text-neutral-500 hover:text-neutral-300"
          >
            介绍页 ↗
          </a>
          <Link
            href="/projects/new"
            className="rounded-md bg-neutral-100 px-3 py-1.5 text-sm font-medium text-neutral-900 hover:bg-white"
          >
            新建项目
          </Link>
        </div>
      </header>

      {msg ? (
        <p className="mt-6 rounded-md border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-300">
          {msg}
        </p>
      ) : null}

      {error ? (
        <p className="mt-6 rounded-md border border-red-900/60 bg-red-950/20 px-3 py-2 text-sm text-red-300">
          {error}
        </p>
      ) : null}

      <section className="mt-8">
        {projects.length === 0 ? (
          <div className="rounded-lg border border-dashed border-neutral-800 px-6 py-12 text-center">
            <p className="text-sm text-neutral-400">还没有项目。</p>
            <p className="mt-1 text-xs text-neutral-600">从一句话想法开始，三步就能立项。</p>
          </div>
        ) : (
          <ul className="divide-y divide-neutral-800 overflow-hidden rounded-lg border border-neutral-800">
            {projects.map((project) => (
              <li key={project.id}>
                <Link
                  href={`/projects/${project.id}`}
                  className="flex items-center justify-between px-4 py-3 hover:bg-neutral-900"
                >
                  <span className="flex items-center gap-3">
                    <span className="text-sm font-medium">{project.title}</span>
                    <span className="rounded border border-neutral-700 px-1.5 py-0.5 text-[11px] text-neutral-400">
                      {project.profile === 'webnovel' ? '网文' : '文学向'}
                    </span>
                    {project.genre ? <span className="text-xs text-neutral-500">{project.genre}</span> : null}
                  </span>
                  <span className="text-xs text-neutral-600">
                    {new Date(project.updatedAt).toLocaleString('zh-CN')}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {deleted.length ? (
        <section className="mt-10 border-t border-neutral-800 pt-6">
          <details>
            <summary className="cursor-pointer text-xs text-neutral-500 hover:text-neutral-300">
              已删除（{deleted.length}）
            </summary>
            <p className="mt-2 text-[11px] leading-5 text-neutral-600">
              删掉的稿子和设定都还在库里，恢复后一条不少。<br />
              「彻底删除」会把这个项目的章节、正文、设定、伏笔、审校意见、状态账本、版本历史、索引全部清掉，
              <span className="text-neutral-400">不可恢复</span>；清之前会再导出一份 Markdown 备份。
            </p>
            <ul className="mt-2 divide-y divide-neutral-800 rounded-lg border border-neutral-800">
              {deleted.map((project) => (
                <li key={project.id} className="px-4 py-2">
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="truncate text-sm text-neutral-400 line-through">
                        {project.title}
                      </span>
                      <span className="shrink-0 text-[11px] text-neutral-600">
                        {project.deletedAt ? new Date(project.deletedAt).toLocaleString('zh-CN') : ''}
                      </span>
                    </span>

                    <div className="flex shrink-0 items-center gap-2">
                      <form action={restoreProjectAction}>
                        <input type="hidden" name="projectId" value={project.id} />
                        <button
                          type="submit"
                          className="rounded border border-neutral-700 px-2 py-0.5 text-xs text-neutral-300 hover:border-neutral-500"
                        >
                          恢复
                        </button>
                      </form>

                      <details>
                        <summary className="cursor-pointer list-none rounded border border-neutral-800 px-2 py-0.5 text-xs text-neutral-500 hover:border-red-900 hover:text-red-400">
                          彻底删除
                        </summary>
                        <form
                          action={purgeProjectAction}
                          className="mt-2 flex items-center justify-end gap-2"
                        >
                          <input type="hidden" name="projectId" value={project.id} />
                          <input
                            name="title"
                            placeholder={`输入「${project.title}」确认`}
                            autoComplete="off"
                            className="w-48 rounded border border-neutral-700 bg-neutral-950 px-2 py-1 text-xs text-neutral-200 outline-none focus:border-neutral-500"
                          />
                          <button
                            type="submit"
                            className="rounded border border-red-900 px-2 py-1 text-xs text-red-400 hover:border-red-700 hover:text-red-300"
                          >
                            永久删除
                          </button>
                        </form>
                      </details>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </details>
        </section>
      ) : null}
    </main>
  );
}
