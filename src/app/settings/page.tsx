import Link from 'next/link';
import { cookies } from 'next/headers';
import { THEME_COOKIE, THEMES, findTheme, resolveTheme } from '@/lib/theme';
import { setThemeAction } from './actions';

export const dynamic = 'force-dynamic';

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ msg?: string }>;
}) {
  const { msg } = await searchParams;
  const current = resolveTheme((await cookies()).get(THEME_COOKIE)?.value);

  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <Link href="/" className="text-xs text-neutral-500 hover:text-neutral-300">
        ← 首页
      </Link>

      <h1 className="mt-4 text-xl font-semibold">设置</h1>

      {msg ? (
        <p className="mt-4 rounded-md border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-300">
          {msg}
        </p>
      ) : null}

      <section className="mt-8">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-medium text-neutral-300">主题</h2>
          <span className="text-xs text-neutral-600">当前：{findTheme(current).name}</span>
        </div>
        <p className="mt-1 text-xs text-neutral-600">
          选中的主题存在浏览器 cookie 里，服务端渲染时就带上，刷新不会闪。
        </p>

        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {THEMES.map((theme) => {
            const active = theme.id === current;
            return (
              <li
                key={theme.id}
                className={
                  active
                    ? 'rounded-lg border border-neutral-600 p-3'
                    : 'rounded-lg border border-neutral-800 p-3'
                }
              >
                {/* 色卡用字面量，才能预览到"别的主题长什么样" */}
                <div
                  className="h-20 rounded-md p-2"
                  style={{ background: theme.swatch.bg }}
                  aria-hidden
                >
                  <div
                    className="h-full rounded border p-2"
                    style={{
                      background: theme.swatch.panel,
                      borderColor: `${theme.swatch.text}33`,
                    }}
                  >
                    <div
                      className="h-1.5 w-14 rounded-sm"
                      style={{ background: theme.swatch.text }}
                    />
                    <div
                      className="mt-2 h-1.5 w-9 rounded-sm"
                      style={{ background: theme.swatch.accent }}
                    />
                    <div
                      className="mt-2 h-1.5 w-20 rounded-sm opacity-40"
                      style={{ background: theme.swatch.text }}
                    />
                  </div>
                </div>

                <div className="mt-3 flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">
                      {theme.name}
                      {theme.dark ? null : <span className="ml-2 text-xs text-neutral-600">浅</span>}
                    </p>
                    <p className="mt-0.5 text-xs text-neutral-500">{theme.description}</p>
                  </div>

                  {active ? (
                    <span className="shrink-0 rounded border border-neutral-700 px-2 py-0.5 text-xs text-neutral-400">
                      使用中
                    </span>
                  ) : (
                    <form action={setThemeAction} className="shrink-0">
                      <input type="hidden" name="theme" value={theme.id} />
                      <button
                        type="submit"
                        className="rounded border border-neutral-700 px-2 py-0.5 text-xs hover:border-neutral-500"
                      >
                        切换
                      </button>
                    </form>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="mt-10 border-t border-neutral-800 pt-6">
        <h2 className="text-sm font-medium text-neutral-300">还没做的</h2>
        <p className="mt-1 text-xs text-neutral-600">
          字号与行距调节仍在需求池里（REQ-008）。主题目前不跟随系统深浅色，需要手动选。
        </p>
      </section>
    </main>
  );
}
