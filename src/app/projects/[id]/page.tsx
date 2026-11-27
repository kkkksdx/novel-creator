import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/server/db/client';
import { getProject } from '@/server/db/repositories/projects';
import { listOutlineNodes } from '@/server/db/repositories/outline';
import { listBibleEntities } from '@/server/db/repositories/bible';
import { Shortcuts } from '@/components/shortcuts';

export const dynamic = 'force-dynamic';

const sections = [
  { key: 'bible', label: '故事圣经', hint: '人物、世界观、术语、文风' },
  { key: 'outline', label: '大纲工作台', hint: '种子 → 故事弧 → 章节' },
  { key: 'history', label: '版本历史', hint: '改动记录与回滚' },
  { key: 'cost', label: '成本面板', hint: '调用量与花费' },
] as const;

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const project = getProject(db, id);
  if (!project) notFound();

  const premiseNode = listOutlineNodes(db, project.id, 'premise')[0];
  const characters = listBibleEntities(db, project.id, 'character');
  const chapters = listOutlineNodes(db, project.id, 'chapter');

  const premise = (premiseNode?.payload ?? {}) as Record<string, unknown>;

  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <Link href="/" className="text-xs text-neutral-500 hover:text-neutral-300">
        ← 全部项目
      </Link>

      <header className="mt-4 flex items-baseline justify-between">
        <div>
          <h1 className="text-xl font-semibold">{project.title}</h1>
          <p className="mt-1 text-xs text-neutral-500">
            {project.profile === 'webnovel' ? '网文' : '文学向'}
            {project.genre ? ` · ${project.genre}` : ''} · 目标 {project.targetWords.toLocaleString('zh-CN')} 字
          </p>
        </div>
        <span className="text-xs text-neutral-600">v{project.version}</span>
      </header>

      <div className="mt-3 flex gap-3">
        <a
          href={`/api/export/${project.id}`}
          className="rounded border border-neutral-700 px-3 py-1 text-xs text-neutral-300 hover:border-neutral-500"
        >
          导出整本 Markdown
        </a>
        <Link
          href={`/projects/${project.id}/cost`}
          className="rounded border border-neutral-800 px-3 py-1 text-xs text-neutral-500 hover:border-neutral-600"
        >
          查看花费
        </Link>
      </div>

      <section className="mt-8 rounded-lg border border-neutral-800 p-4">
        <h2 className="text-sm font-medium text-neutral-300">种子草稿</h2>
        {premiseNode ? (
          <dl className="mt-3 space-y-2 text-sm">
            <div>
              <dt className="text-xs text-neutral-500">一句话卖点</dt>
              <dd>{String(premise.logline || '未填')}</dd>
            </div>
            <div>
              <dt className="text-xs text-neutral-500">主角想要</dt>
              <dd>{String(premise.protagonistWant || '未填')}</dd>
            </div>
            <div>
              <dt className="text-xs text-neutral-500">主要阻力</dt>
              <dd>{String(premise.mainObstacle || '未填')}</dd>
            </div>
          </dl>
        ) : (
          <p className="mt-2 text-sm text-neutral-500">还没有种子。</p>
        )}
      </section>

      <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {sections.map((s) => (
          <Link
            key={s.key}
            href={`/projects/${project.id}/${s.key}`}
            className="rounded-lg border border-neutral-800 p-4 hover:border-neutral-600"
          >
            <p className="text-sm font-medium">{s.label}</p>
            <p className="mt-1 text-xs text-neutral-500">{s.hint}</p>
          </Link>
        ))}
      </section>

      <section className="mt-6 flex gap-6 text-xs text-neutral-500">
        <span>角色 {characters.length}</span>
        <span>章节 {chapters.length}</span>
      </section>

      <Shortcuts projectId={project.id} />
    </main>
  );
}
