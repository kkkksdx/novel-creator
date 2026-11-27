import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/server/db/client';
import { runRules } from '@/domain/rules';
import { groupByChapter, sortFindings, summarize } from '@/domain/rules/report';
import type { RuleFinding } from '@/domain/rules';
import { buildOutlineContext } from '@/server/outline/context';
import { embedTexts, cosine } from '@/server/ai/embedding';
import { listBeats, toBeat } from '@/server/db/repositories/beats';
import { listReviewFindings } from '@/server/db/repositories/review-findings';
import { getLedger, readLedger } from '@/server/db/repositories/state-ledgers';
import { summarizeLedger } from '@/domain/state';
import type { Beat } from '@/domain/schema';
import { DraftPanel } from '@/components/draft-panel';
import { Shortcuts } from '@/components/shortcuts';
import {
  createChapterAction,
  fixChapterAction,
  generateBeatsAction,
  resolveFindingAction,
  reviewChapterAction,
  saveChapterAction,
  toggleLockAction,
  updateLedgerAction,
} from './actions';

export const dynamic = 'force-dynamic';

function Dot({ findings }: { findings: RuleFinding[] }) {
  const error = findings.some((f) => f.severity === 'error');
  const warn = findings.some((f) => f.severity === 'warn');
  const color = error ? 'bg-red-500' : warn ? 'bg-amber-500' : 'bg-emerald-600';
  return <span className={`inline-block h-2 w-2 shrink-0 rounded-full ${color}`} title={`${findings.length} 条`} />;
}

export default async function OutlinePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; msg?: string; dup?: string }>;
}) {
  const { id } = await params;
  const { error, msg, dup } = await searchParams;
  const searchParams_dup = dup ?? '';
  const db = getDb();
  const context = buildOutlineContext(db, id);
  if (!context) notFound();

  const { project, premise, chapters, chapterNodes, characters, glossary } = context;
  const beatsByChapter = new Map(
    chapterNodes.map((node) => [
      node.id,
      listBeats(db, node.id)
        .map(toBeat)
        .filter((beat): beat is Beat => beat !== null),
    ]),
  );
  const reviewByChapter = new Map(
    chapterNodes.map((node) => [node.id, listReviewFindings(db, node.id)]),
  );
  const ledgerByChapter = new Map(
    chapterNodes.map((node) => [node.id, readLedger(getLedger(db, node.id))]),
  );

  const dupMode = searchParams_dup === '1';

  // 查重模式才跑 embedding，避免每次打开页面都加载模型
  let similarity: ((a: string, b: string) => number) | undefined;
  if (dupMode && chapters.length > 1) {
    const vectors = await embedTexts(chapters.map((chapter) => chapter.purpose));
    const indexOf = new Map(chapters.map((chapter, i) => [chapter.purpose, i]));
    similarity = (a, b) => {
      const ia = indexOf.get(a);
      const ib = indexOf.get(b);
      if (ia === undefined || ib === undefined) return 0;
      return cosine(vectors[ia]!, vectors[ib]!);
    };
  }

  const findings =
    premise && chapters.length
      ? sortFindings(
          runRules({
            profile: premise.profile,
            premise,
            chapters,
            foreshadows: context.foreshadows,
            characters,
            glossary,
            similarity,
          }),
        )
      : [];
  const summary = summarize(findings);
  const byChapter = groupByChapter(findings);
  const topIssues = findings.filter((f) => f.severity === 'error').slice(0, 5);

  return (
    <main className="mx-auto max-w-6xl px-6 py-12">
      <Link href={`/projects/${project.id}`} className="text-xs text-neutral-500 hover:text-neutral-300">
        ← {project.title}
      </Link>

      {error ? (
        <p className="mt-4 rounded-md border border-red-900 bg-red-950/40 px-3 py-2 text-sm text-red-300">
          {error}
        </p>
      ) : null}

      {msg ? (
        <p className="mt-4 rounded-md border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-300">
          {msg}
        </p>
      ) : null}

      <div className="mt-4 grid gap-6 lg:grid-cols-[300px_1fr]">
        {/* 左：问与答 */}
        <aside className="space-y-4">
          <section className="rounded-lg border border-neutral-800 p-4">
            <h2 className="text-xs font-medium text-neutral-400">当前状态</h2>
            <ul className="mt-3 space-y-2 text-sm">
              <li className="flex items-center justify-between">
                <span className="text-neutral-400">种子</span>
                <span className={premise ? 'text-emerald-500' : 'text-amber-500'}>
                  {premise ? '完整' : '未完成'}
                </span>
              </li>
              <li className="flex items-center justify-between">
                <span className="text-neutral-400">章节</span>
                <span>{chapters.length}</span>
              </li>
              <li className="flex items-center justify-between">
                <span className="text-neutral-400">圣经角色</span>
                <span>{characters.length}</span>
              </li>
            </ul>
            {!premise ? (
              <p className="mt-3 text-xs text-neutral-500">
                种子字段不全，校验已暂停。补齐主题、反命题、结局方向等字段后自动恢复。
              </p>
            ) : null}
          </section>

          <section className="rounded-lg border border-neutral-800 p-4">
            <h2 className="text-xs font-medium text-neutral-400">校验</h2>
            <div className="mt-3 flex gap-4 text-sm">
              <span className="text-red-400">{summary.errors} 错</span>
              <span className="text-amber-400">{summary.warns} 警</span>
              <span className="text-neutral-500">{summary.infos} 提示</span>
            </div>
            <Link
              href={`/projects/${project.id}/outline${dupMode ? '' : '?dup=1'}`}
              className="mt-2 inline-block text-xs text-sky-400 hover:text-sky-300"
            >
              {dupMode ? '关闭查重' : '检查章节重复'}
            </Link>
            {topIssues.length ? (
              <ul className="mt-3 space-y-2 text-xs text-neutral-400">
                {topIssues.map((f, i) => (
                  <li key={`${f.ruleId}-${i}`} className="flex gap-2">
                    <span className="shrink-0 text-neutral-600">{f.ruleId}</span>
                    <span>{f.message}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-xs text-neutral-600">
                {chapters.length ? '没有阻断性问题。' : '还没有章节可校验。'}
              </p>
            )}
          </section>

          <p className="px-1 text-xs text-neutral-600">
            对话式提问区（左栏）接入 Agent 后启用；现在先保证结构可编辑、可校验。
          </p>
        </aside>

        {/* 右：结构 */}
        <section>
          <div className="flex items-baseline justify-between">
            <h1 className="text-lg font-semibold">章节大纲</h1>
            <form action={createChapterAction}>
              <input type="hidden" name="projectId" value={project.id} />
              <button
                type="submit"
                className="rounded-md border border-neutral-700 px-3 py-1.5 text-xs hover:border-neutral-500"
              >
                + 新增章节
              </button>
            </form>
          </div>

          {chapters.length === 0 ? (
            <p className="mt-8 rounded-lg border border-dashed border-neutral-800 px-6 py-12 text-center text-sm text-neutral-500">
              还没有章节。先新增一章，或等 Agent 生成。
            </p>
          ) : (
            <ul className="mt-4 space-y-1">
              {chapterNodes.map((node, i) => {
                const chapter = chapters[i]!;
                const own = byChapter.get(chapter.index) ?? [];
                return (
                  <li key={node.id} className="rounded border border-neutral-800">
                    <details>
                      <summary className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm">
                        <Dot findings={own} />
                        <span className="w-8 shrink-0 text-neutral-500">{chapter.index}</span>
                        <span className="w-40 shrink-0 truncate">{chapter.title || '未命名'}</span>
                        <span className="flex-1 truncate text-xs text-neutral-500">
                          {chapter.purpose || '目的未填'}
                        </span>
                        {chapter.hookStrength ? (
                          <span className="shrink-0 text-xs text-neutral-500">
                            钩 {chapter.hookStrength}
                          </span>
                        ) : null}
                      </summary>

                      <div className="border-t border-neutral-800 p-3">
                        <div className="mb-2 flex items-center justify-between border-b border-neutral-800 pb-2">
                          <span className="text-xs text-neutral-500">
                            {chapter.status === 'locked'
                              ? '已锁定：生成类操作已禁用'
                              : chapter.status === 'checked'
                                ? '已校对'
                                : '草稿'}
                          </span>
                          {chapter.status === 'locked' ? (
                            <details className="relative">
                              <summary className="cursor-pointer rounded border border-neutral-700 px-2 py-0.5 text-xs hover:border-neutral-500">
                                解锁
                              </summary>
                              <form action={toggleLockAction} className="mt-2">
                                <input type="hidden" name="projectId" value={project.id} />
                                <input type="hidden" name="chapterId" value={node.id} />
                                <input type="hidden" name="intent" value="unlock" />
                                <input type="hidden" name="confirm" value="yes" />
                                <p className="text-xs text-amber-500/80">
                                  解锁后这一章可能被重新生成覆盖，确定？
                                </p>
                                <button
                                  type="submit"
                                  className="mt-1 rounded border border-amber-800 px-2 py-0.5 text-xs text-amber-400"
                                >
                                  确认解锁
                                </button>
                              </form>
                            </details>
                          ) : (
                            <form action={toggleLockAction}>
                              <input type="hidden" name="projectId" value={project.id} />
                              <input type="hidden" name="chapterId" value={node.id} />
                              <input type="hidden" name="intent" value="lock" />
                              <button
                                type="submit"
                                className="rounded border border-neutral-700 px-2 py-0.5 text-xs hover:border-neutral-500"
                              >
                                锁定本章
                              </button>
                            </form>
                          )}
                        </div>

                        {(() => {
                          const beats = beatsByChapter.get(node.id) ?? [];
                          return (
                            <div className="mb-3 rounded border border-neutral-800 p-2">
                              <div className="flex items-center justify-between">
                                <span className="text-xs text-neutral-400">场景节拍 {beats.length}</span>
                                <form action={generateBeatsAction}>
                                  <input type="hidden" name="projectId" value={project.id} />
                                  <input type="hidden" name="chapterId" value={node.id} />
                                  <button
                                    type="submit"
                                    className="rounded border border-neutral-700 px-2 py-0.5 text-xs hover:border-neutral-500"
                                  >
                                    生成节拍
                                  </button>
                                </form>
                              </div>
                              {beats.length ? (
                                <ol className="mt-2 space-y-1.5 text-xs text-neutral-400">
                                  {beats.map((b, i) => (
                                    <li key={i}>
                                      <span
                                        className={
                                          b.kind === 'scene' ? 'text-sky-400' : 'text-violet-400'
                                        }
                                      >
                                        {b.kind === 'scene' ? '场景' : '余波'}
                                      </span>
                                      <span className="mx-1">·</span>
                                      {b.goal} → {b.outcome}
                                      <span className="block text-neutral-600">
                                        新信息：{b.infoGain}
                                      </span>
                                    </li>
                                  ))}
                                </ol>
                              ) : (
                                <p className="mt-2 text-xs text-neutral-600">
                                  还没有节拍。点「生成节拍」由模型拆解，或先补全本章目的。
                                </p>
                              )}
                            </div>
                          );
                        })()}

                        {(() => {
                          const payload = (node.payload ?? {}) as Record<string, unknown>;
                          const manuscript = (payload.manuscript ?? {}) as Record<string, unknown>;
                          const draftText = typeof manuscript.text === 'string' ? manuscript.text : '';
                          return (
                            <DraftPanel
                              projectId={project.id}
                              chapterId={node.id}
                              initialText={draftText}
                            />
                          );
                        })()}

                        {(() => {
                          const findings = reviewByChapter.get(node.id) ?? [];
                          const open = findings.filter((f) => f.status === 'open');
                          return (
                            <div className="mb-3 rounded border border-neutral-800 p-2">
                              <div className="flex items-center justify-between">
                                <span className="text-xs text-neutral-400">
                                  审校意见 {open.length} 待处理 / {findings.length} 条
                                </span>
                                <form action={reviewChapterAction}>
                                  <input type="hidden" name="projectId" value={project.id} />
                                  <input type="hidden" name="chapterId" value={node.id} />
                                  <button
                                    type="submit"
                                    className="rounded border border-neutral-700 px-2 py-0.5 text-xs hover:border-neutral-500"
                                  >
                                    {findings.length ? '重新审校' : '生成审校'}
                                  </button>
                                </form>
                              </div>

                              {findings.length ? (
                                <ul className="mt-2 space-y-2 text-xs">
                                  {findings.map((finding) => (
                                    <li
                                      key={finding.id}
                                      className={finding.status === 'open' ? '' : 'opacity-40'}
                                    >
                                      <div className="flex items-start gap-2">
                                        <span
                                          className={
                                            finding.severity === 'error'
                                              ? 'text-red-400'
                                              : finding.severity === 'warn'
                                                ? 'text-amber-400'
                                                : 'text-neutral-500'
                                          }
                                        >
                                          [{finding.category}]
                                        </span>
                                        <span className="flex-1 text-neutral-300">{finding.issue}</span>
                                        {finding.status === 'open' ? (
                                          <form action={resolveFindingAction} className="shrink-0">
                                            <input type="hidden" name="projectId" value={project.id} />
                                            <input type="hidden" name="findingId" value={finding.id} />
                                            <input type="hidden" name="status" value="ignored" />
                                            <button
                                              type="submit"
                                              className="text-neutral-600 hover:text-neutral-400"
                                            >
                                              忽略
                                            </button>
                                          </form>
                                        ) : (
                                          <span className="shrink-0 text-neutral-600">
                                            {finding.status === 'ignored' ? '已忽略' : '已修'}
                                          </span>
                                        )}
                                      </div>
                                      {finding.quote ? (
                                        <p className="mt-1 border-l-2 border-neutral-800 pl-2 text-neutral-500">
                                          「{finding.quote}」
                                        </p>
                                      ) : null}
                                      {finding.suggestion ? (
                                        <p className="mt-1 text-neutral-400">改法：{finding.suggestion}</p>
                                      ) : null}
                                    </li>
                                  ))}
                                </ul>
                              ) : (
                                <p className="mt-2 text-xs text-neutral-600">
                                  还没有审校。先生成正文，再让编辑挑问题。
                                </p>
                              )}
                            </div>
                          );
                        })()}

                        {(() => {
                          const ledger = ledgerByChapter.get(node.id) ?? null;
                          return (
                            <div className="mb-3 rounded border border-neutral-800 p-2">
                              <div className="flex items-center justify-between">
                                <span className="text-xs text-neutral-400">本章结束时状态</span>
                                <form action={updateLedgerAction}>
                                  <input type="hidden" name="projectId" value={project.id} />
                                  <input type="hidden" name="chapterId" value={node.id} />
                                  <button
                                    type="submit"
                                    className="rounded border border-neutral-700 px-2 py-0.5 text-xs hover:border-neutral-500"
                                  >
                                    {ledger ? '更新状态' : '回写状态'}
                                  </button>
                                </form>
                              </div>
                              {ledger ? (
                                <div className="mt-2 space-y-1 text-xs text-neutral-400">
                                  <p>{summarizeLedger(ledger)}</p>
                                  {ledger.worldFacts.length ? (
                                    <p className="text-neutral-500">
                                      新事实：{ledger.worldFacts.join('；')}
                                    </p>
                                  ) : null}
                                  {ledger.openThreads.length ? (
                                    <p className="text-neutral-500">
                                      未结线：{ledger.openThreads.join('；')}
                                    </p>
                                  ) : null}
                                </div>
                              ) : (
                                <p className="mt-2 text-xs text-neutral-600">
                                  还没有记录。写完正文后回写，后续章节会以它为准。
                                </p>
                              )}
                            </div>
                          );
                        })()}

                        {own.length ? (
                          <div className="mb-3 flex items-start justify-between gap-3">
                            <ul className="space-y-1 text-xs">
                              {own.map((f, k) => (
                                <li
                                  key={k}
                                  className={
                                    f.severity === 'error'
                                      ? 'text-red-400'
                                      : f.severity === 'warn'
                                        ? 'text-amber-400'
                                        : 'text-neutral-500'
                                  }
                                >
                                  {f.ruleId} · {f.message}
                                </li>
                              ))}
                            </ul>
                            {own.some((f) => f.field) ? (
                              <form action={fixChapterAction} className="shrink-0">
                                <input type="hidden" name="projectId" value={project.id} />
                                <input type="hidden" name="chapterId" value={node.id} />
                                <button
                                  type="submit"
                                  className="rounded border border-neutral-700 px-2 py-1 text-xs hover:border-neutral-500"
                                >
                                  一键修
                                </button>
                              </form>
                            ) : null}
                          </div>
                        ) : null}

                        <form action={saveChapterAction} className="space-y-2">
                          <input type="hidden" name="projectId" value={project.id} />
                          <input type="hidden" name="id" value={node.id} />

                          <div className="grid grid-cols-2 gap-2">
                            <input
                              name="index"
                              defaultValue={chapter.index}
                              className="rounded border border-neutral-800 bg-neutral-950 px-2 py-1.5 text-sm"
                              placeholder="序号"
                            />
                            <input
                              name="title"
                              defaultValue={chapter.title}
                              className="rounded border border-neutral-800 bg-neutral-950 px-2 py-1.5 text-sm"
                              placeholder="标题"
                            />
                          </div>

                          <textarea
                            name="purpose"
                            defaultValue={chapter.purpose}
                            rows={2}
                            placeholder="本章必须发生什么（写“发生了什么”，不写形容词）"
                            className="w-full rounded border border-neutral-800 bg-neutral-950 px-2 py-1.5 text-sm"
                          />

                          <div className="grid grid-cols-2 gap-2">
                            <input
                              name="conflict"
                              defaultValue={chapter.conflict}
                              placeholder="冲突"
                              className="rounded border border-neutral-800 bg-neutral-950 px-2 py-1.5 text-sm"
                            />
                            <input
                              name="cost"
                              defaultValue={chapter.cost}
                              placeholder="代价"
                              className="rounded border border-neutral-800 bg-neutral-950 px-2 py-1.5 text-sm"
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <input
                              name="valueShiftFrom"
                              defaultValue={chapter.valueShift.from}
                              placeholder="转折前（从）"
                              className="rounded border border-neutral-800 bg-neutral-950 px-2 py-1.5 text-sm"
                            />
                            <input
                              name="valueShiftTo"
                              defaultValue={chapter.valueShift.to}
                              placeholder="转折后（到）"
                              className="rounded border border-neutral-800 bg-neutral-950 px-2 py-1.5 text-sm"
                            />
                          </div>

                          <input
                            name="hook"
                            defaultValue={chapter.hook}
                            placeholder="章末钩子"
                            className="w-full rounded border border-neutral-800 bg-neutral-950 px-2 py-1.5 text-sm"
                          />

                          <div className="grid grid-cols-4 gap-2">
                            <select
                              name="hookStrength"
                              defaultValue={chapter.hookStrength ?? ''}
                              className="rounded border border-neutral-800 bg-neutral-950 px-2 py-1.5 text-sm"
                            >
                              <option value="">钩子强度</option>
                              {[1, 2, 3, 4, 5].map((n) => (
                                <option key={n} value={n}>
                                  {n}
                                </option>
                              ))}
                            </select>
                            <select
                              name="beatType"
                              defaultValue={chapter.beatType ?? ''}
                              className="rounded border border-neutral-800 bg-neutral-950 px-2 py-1.5 text-sm"
                            >
                              <option value="">节奏类型</option>
                              <option value="爽点">爽点</option>
                              <option value="虐点">虐点</option>
                              <option value="铺垫">铺垫</option>
                              <option value="转折">转折</option>
                            </select>
                            <input
                              name="pov"
                              defaultValue={chapter.pov}
                              placeholder="POV"
                              className="rounded border border-neutral-800 bg-neutral-950 px-2 py-1.5 text-sm"
                            />
                            <input
                              name="targetWords"
                              defaultValue={chapter.targetWords}
                              placeholder="目标字数"
                              className="rounded border border-neutral-800 bg-neutral-950 px-2 py-1.5 text-sm"
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <input
                              name="time"
                              defaultValue={chapter.time}
                              placeholder="时间"
                              className="rounded border border-neutral-800 bg-neutral-950 px-2 py-1.5 text-sm"
                            />
                            <input
                              name="place"
                              defaultValue={chapter.place}
                              placeholder="地点"
                              className="rounded border border-neutral-800 bg-neutral-950 px-2 py-1.5 text-sm"
                            />
                          </div>

                          <input
                            name="cast"
                            defaultValue={chapter.cast.join('，')}
                            placeholder="登场角色，用逗号分隔"
                            className="w-full rounded border border-neutral-800 bg-neutral-950 px-2 py-1.5 text-sm"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              name="setup"
                              defaultValue={chapter.setup.join('，')}
                              placeholder="埋设伏笔 ID（逗号分隔）"
                              className="rounded border border-neutral-800 bg-neutral-950 px-2 py-1.5 text-sm"
                            />
                            <input
                              name="payoff"
                              defaultValue={chapter.payoff.join('，')}
                              placeholder="回收伏笔 ID（逗号分隔）"
                              className="rounded border border-neutral-800 bg-neutral-950 px-2 py-1.5 text-sm"
                            />
                          </div>

                          <button
                            type="submit"
                            className="rounded bg-neutral-100 px-3 py-1.5 text-xs font-medium text-neutral-900"
                          >
                            保存本章
                          </button>
                        </form>
                      </div>
                    </details>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <Shortcuts projectId={project.id} />
    </main>
  );
}
