import Link from 'next/link';
import { getDb } from '@/server/db/client';
import { listProjects } from '@/server/db/repositories/projects';

export const dynamic = 'force-dynamic';

export default function HomePage() {
  const projects = listProjects(getDb());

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
    </main>
  );
}
