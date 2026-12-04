import Link from 'next/link';
import { LOG_LEVELS, isLogLevel, minLevel, resolveLogDir, type LogLevel } from '@/server/logging/logger';
import { listLogFiles, readRecentLogs } from '@/server/logging/reader';

export const dynamic = 'force-dynamic';

const LEVEL_STYLE: Record<LogLevel, string> = {
  debug: 'text-neutral-500 border-neutral-700',
  info: 'text-sky-400 border-sky-800/60',
  warn: 'text-amber-400 border-amber-800/60',
  error: 'text-red-400 border-red-800/60',
};

export default async function LogsPage({
  searchParams,
}: {
  searchParams: Promise<{ level?: string; limit?: string }>;
}) {
  const { level, limit } = await searchParams;
  const activeLevel = isLogLevel(level) ? level : undefined;
  const limitValue = Number(limit);
  const take = Number.isFinite(limitValue) && limitValue > 0 ? Math.min(limitValue, 2000) : 500;

  const dir = resolveLogDir();
  const files = listLogFiles(dir);
  const entries = readRecentLogs({ limit: take, level: activeLevel });

  const totalBytes = files.reduce((sum, file) => sum + file.bytes, 0);

  return (
    <main className="mx-auto max-w-5xl px-6 py-12">
      <Link href="/" className="text-xs text-neutral-500 hover:text-neutral-300">
        ← 首页
      </Link>

      <h1 className="mt-4 text-xl font-semibold">运行日志</h1>
      <p className="mt-1 text-sm text-neutral-500">
        {files.length} 个文件 · {(totalBytes / 1024).toFixed(1)} KB · 默认只记 {minLevel()} 及以上 ·{' '}
        <span className="mono text-xs text-neutral-600">{dir}</span>
      </p>

      <nav className="mt-4 flex flex-wrap items-center gap-2 text-xs">
        <Link
          href="/logs"
          className={
            activeLevel
              ? 'rounded border border-neutral-800 px-2 py-0.5 text-neutral-400 hover:border-neutral-600'
              : 'rounded border border-neutral-600 px-2 py-0.5 text-neutral-200'
          }
        >
          全部
        </Link>
        {LOG_LEVELS.map((item) => (
          <Link
            key={item}
            href={`/logs?level=${item}`}
            className={
              activeLevel === item
                ? 'rounded border border-neutral-600 px-2 py-0.5 text-neutral-200'
                : 'rounded border border-neutral-800 px-2 py-0.5 text-neutral-400 hover:border-neutral-600'
            }
          >
            {item}
          </Link>
        ))}
        <span className="ml-auto text-neutral-600">最近 {entries.length} 条</span>
      </nav>

      {entries.length === 0 ? (
        <p className="mt-8 rounded-lg border border-dashed border-neutral-800 px-6 py-12 text-center text-sm text-neutral-500">
          {files.length === 0
            ? '还没有日志文件。跑一次生成或触发一次错误后回来看。'
            : '这个级别下没有记录。'}
        </p>
      ) : (
        <ul className="mt-4 space-y-1">
          {entries.map((entry, index) => {
            const { t, level: entryLevel, event, ...rest } = entry;
            const detail = Object.keys(rest).length ? JSON.stringify(rest, null, 2) : '';

            return (
              <li
                key={`${entry.t}-${index}`}
                className="rounded border border-neutral-800 bg-neutral-950/40"
              >
                <details>
                  <summary className="flex cursor-pointer items-baseline gap-3 px-3 py-1.5 text-xs">
                    <span className="mono w-40 shrink-0 text-neutral-500">
                      {new Date(t).toLocaleString('zh-CN')}
                    </span>
                    <span
                      className={`shrink-0 rounded border px-1 text-[11px] ${LEVEL_STYLE[entryLevel]}`}
                    >
                      {entryLevel}
                    </span>
                    <span className="mono flex-1 truncate text-neutral-300">{event}</span>
                  </summary>

                  {detail ? (
                    <pre className="mono max-h-64 overflow-auto border-t border-neutral-800 px-3 py-2 text-[11px] leading-5 text-neutral-400">
                      {detail}
                    </pre>
                  ) : (
                    <p className="border-t border-neutral-800 px-3 py-2 text-[11px] text-neutral-600">
                      没有额外字段。
                    </p>
                  )}
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
