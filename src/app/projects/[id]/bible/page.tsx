import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/server/db/client';
import { getProject } from '@/server/db/repositories/projects';
import { listBibleEntities } from '@/server/db/repositories/bible';
import type { BibleEntity } from '@/server/db/schema';
import { createEntityAction, deleteEntityAction, updateEntityAction } from './actions';
import { Shortcuts } from '@/components/shortcuts';

export const dynamic = 'force-dynamic';

const KINDS = [
  { kind: 'character', title: '人物', hint: '欲望、需求、缺陷，决定弧线' },
  { kind: 'world', title: '世界观', hint: '规则、禁忌、势力' },
  { kind: 'glossary', title: '术语', hint: '专名表，保证前后一致' },
  { kind: 'style', title: '文风', hint: '样张与禁忌，约束执笔' },
] as const;

type Kind = (typeof KINDS)[number]['kind'];

const ROLE_LABEL: Record<string, string> = {
  protagonist: '主角',
  antagonist: '对手',
  supporting: '配角',
};

function Fields({ kind, entity }: { kind: Kind; entity?: BibleEntity }) {
  const payload = (entity?.payload ?? {}) as Record<string, string | undefined>;

  if (kind === 'character') {
    return (
      <div className="space-y-2">
        <select
          name="role"
          defaultValue={payload.role ?? 'supporting'}
          className="w-full rounded border border-neutral-800 bg-neutral-950 px-2 py-1.5 text-sm"
        >
          <option value="protagonist">主角</option>
          <option value="antagonist">对手</option>
          <option value="supporting">配角</option>
        </select>
        <input
          name="want"
          defaultValue={payload.want ?? ''}
          placeholder="外部欲望：想要什么"
          className="w-full rounded border border-neutral-800 bg-neutral-950 px-2 py-1.5 text-sm"
        />
        <input
          name="need"
          defaultValue={payload.need ?? ''}
          placeholder="内在需求：真正缺什么"
          className="w-full rounded border border-neutral-800 bg-neutral-950 px-2 py-1.5 text-sm"
        />
        <input
          name="flaw"
          defaultValue={payload.flaw ?? ''}
          placeholder="致命缺陷"
          className="w-full rounded border border-neutral-800 bg-neutral-950 px-2 py-1.5 text-sm"
        />
      </div>
    );
  }

  return (
    <textarea
      name="detail"
      defaultValue={payload.detail ?? ''}
      rows={3}
      placeholder="补充说明"
      className="w-full rounded border border-neutral-800 bg-neutral-950 px-2 py-1.5 text-sm"
    />
  );
}

export default async function BiblePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const { error } = await searchParams;
  const db = getDb();
  const project = getProject(db, id);
  if (!project) notFound();

  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <Link href={`/projects/${project.id}`} className="text-xs text-neutral-500 hover:text-neutral-300">
        ← {project.title}
      </Link>

      <h1 className="mt-4 text-xl font-semibold">故事圣经</h1>
      <p className="mt-1 text-sm text-neutral-500">
        所有生成都读这里，所有冲突都以这里为准。改设定会影响已写章节，后面由影响面分析提示。
      </p>

      {error ? (
        <p className="mt-4 rounded-md border border-red-900 bg-red-950/40 px-3 py-2 text-sm text-red-300">
          {error}
        </p>
      ) : null}

      <div className="mt-8 space-y-8">
        {KINDS.map(({ kind, title, hint }) => {
          const entities = listBibleEntities(db, project.id, kind as Kind);
          return (
            <section key={kind}>
              <header className="flex items-baseline justify-between border-b border-neutral-800 pb-2">
                <h2 className="text-sm font-medium">
                  {title}
                  <span className="ml-2 text-xs text-neutral-500">{entities.length}</span>
                </h2>
                <span className="text-xs text-neutral-600">{hint}</span>
              </header>

              <ul className="mt-2 space-y-1">
                {entities.map((entity) => {
                  const payload = (entity.payload ?? {}) as Record<string, string | undefined>;
                  return (
                    <li key={entity.id}>
                      <details className="group rounded border border-transparent px-2 py-1 hover:border-neutral-800">
                        <summary className="flex cursor-pointer items-center gap-2 text-sm">
                          <span>{entity.name}</span>
                          {kind === 'character' && payload.role ? (
                            <span className="rounded border border-neutral-700 px-1 text-[11px] text-neutral-400">
                              {ROLE_LABEL[payload.role] ?? payload.role}
                            </span>
                          ) : null}
                          {payload.want ? (
                            <span className="truncate text-xs text-neutral-500">想要：{payload.want}</span>
                          ) : null}
                          {payload.detail ? (
                            <span className="truncate text-xs text-neutral-500">{payload.detail}</span>
                          ) : null}
                        </summary>

                        <form action={updateEntityAction} className="mt-2 space-y-2 pl-3">
                          <input type="hidden" name="projectId" value={project.id} />
                          <input type="hidden" name="id" value={entity.id} />
                          <input type="hidden" name="kind" value={kind} />
                          <input
                            name="name"
                            defaultValue={entity.name}
                            className="w-full rounded border border-neutral-800 bg-neutral-950 px-2 py-1.5 text-sm"
                          />
                          <Fields kind={kind as Kind} entity={entity} />
                          <button
                            type="submit"
                            className="rounded bg-neutral-100 px-2 py-1 text-xs font-medium text-neutral-900"
                          >
                            保存
                          </button>
                        </form>

                        <form action={deleteEntityAction} className="mt-1 pl-3">
                          <input type="hidden" name="projectId" value={project.id} />
                          <input type="hidden" name="id" value={entity.id} />
                          <button type="submit" className="text-xs text-red-400 hover:text-red-300">
                            删除
                          </button>
                        </form>

                        <Link
                          href={`/projects/${project.id}/bible/${entity.id}`}
                          className="mt-1 block pl-3 text-xs text-sky-400 hover:text-sky-300"
                        >
                          查看影响面
                        </Link>
                      </details>
                    </li>
                  );
                })}
              </ul>

              <details className="mt-2 px-2">
                <summary className="cursor-pointer text-xs text-neutral-500 hover:text-neutral-300">
                  + 新增{title}
                </summary>
                <form action={createEntityAction} className="mt-2 space-y-2 pl-3">
                  <input type="hidden" name="projectId" value={project.id} />
                  <input type="hidden" name="kind" value={kind} />
                  <input
                    name="name"
                    required
                    placeholder={`${title}名称`}
                    className="w-full rounded border border-neutral-800 bg-neutral-950 px-2 py-1.5 text-sm"
                  />
                  <Fields kind={kind as Kind} />
                  <button
                    type="submit"
                    className="rounded bg-neutral-100 px-2 py-1 text-xs font-medium text-neutral-900"
                  >
                    添加
                  </button>
                </form>
              </details>
            </section>
          );
        })}
      </div>

      <Shortcuts projectId={project.id} />
    </main>
  );
}
