'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

interface BudgetInfo {
  todayMicros: number;
  todayCalls: number;
  limitMicros: number;
}

interface Snapshot {
  projectId: string;
  info: BudgetInfo;
}

const yuan = (micros: number) => `￥${(micros / 1_000_000).toFixed(2)}`;

function projectIdFromPath(pathname: string): string | null {
  const match = /^\/projects\/([^/]+)/.exec(pathname);
  if (!match || match[1] === 'new') return null;
  return match[1] ?? null;
}

/**
 * 左下角花费挂件：当前项目今日花费与日预算余量。
 * 用 projectId 标记快照，切项目时旧数据自然失效，避免在 effect 里同步清状态。
 */
export function BudgetBadge() {
  const pathname = usePathname();
  const projectId = projectIdFromPath(pathname);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);

  useEffect(() => {
    if (!projectId) return;

    let cancelled = false;
    const load = async () => {
      try {
        const response = await fetch(`/api/budget?projectId=${encodeURIComponent(projectId)}`, {
          cache: 'no-store',
        });
        if (!response.ok) return;
        const info = (await response.json()) as BudgetInfo;
        if (!cancelled) setSnapshot({ projectId, info });
      } catch {
        // 读不到就静默隐藏，不打扰写作
      }
    };

    void load();
    const timer = setInterval(load, 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [projectId]);

  if (!projectId || snapshot?.projectId !== projectId) return null;

  const { info } = snapshot;
  const ratio = info.limitMicros > 0 ? Math.min(1, info.todayMicros / info.limitMicros) : 0;
  const over = info.todayMicros >= info.limitMicros;
  const tone = over ? 'text-red-400' : ratio > 0.8 ? 'text-amber-400' : 'text-neutral-300';

  return (
    <Link
      href={`/projects/${projectId}/cost`}
      title={`今日 ${info.todayCalls} 次调用，点开成本面板`}
      className="fixed bottom-4 left-4 z-40 flex items-center gap-2 rounded-full border border-neutral-700 bg-neutral-900/95 px-3 py-1.5 text-xs text-neutral-400 hover:border-neutral-500"
    >
      <span className="text-neutral-500">今日</span>
      <span className={tone}>{yuan(info.todayMicros)}</span>
      <span className="text-neutral-600">/ {yuan(info.limitMicros)}</span>
      <span className="h-1 w-12 overflow-hidden rounded-full bg-neutral-800">
        <span
          className={`block h-full ${over ? 'bg-red-500' : ratio > 0.8 ? 'bg-amber-500' : 'bg-emerald-600'}`}
          style={{ width: `${Math.round(ratio * 100)}%` }}
        />
      </span>
    </Link>
  );
}
