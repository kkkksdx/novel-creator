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
  /** 与请求时的上下文一致才显示，避免切页闪现旧数据 */
  key: string;
  info?: BudgetInfo;
  failed?: boolean;
}

const yuan = (micros: number) => `￥${(micros / 1_000_000).toFixed(2)}`;

function projectIdFromPath(pathname: string): string | null {
  const match = /^\/projects\/([^/]+)/.exec(pathname);
  if (!match || match[1] === 'new') return null;
  return match[1] ?? null;
}

/**
 * 左下角花费挂件：项目页显示本项目今日花费，其他页面显示全部项目合计。
 * 请求失败也照样显示（标「读取失败」），不允许静默消失。
 */
export function BudgetBadge() {
  const pathname = usePathname();
  const projectId = projectIdFromPath(pathname);
  const key = projectId ?? '__global__';
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      const query = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
      try {
        const response = await fetch(`/api/budget${query}`, { cache: 'no-store' });
        if (!response.ok) throw new Error(String(response.status));
        const info = (await response.json()) as BudgetInfo;
        if (!cancelled) setSnapshot({ key, info });
      } catch {
        if (!cancelled) setSnapshot({ key, failed: true });
      }
    };

    void load();
    const timer = setInterval(load, 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [key, projectId]);

  if (snapshot?.key !== key) {
    return (
      <span className="fixed bottom-4 left-4 z-40 rounded-full border border-neutral-800 bg-neutral-900/95 px-3 py-1.5 text-xs text-neutral-600">
        今日读取中…
      </span>
    );
  }

  if (snapshot.failed || !snapshot.info) {
    return (
      <span
        title="预算接口请求失败，检查服务端日志"
        className="fixed bottom-4 left-4 z-40 rounded-full border border-neutral-800 bg-neutral-900/95 px-3 py-1.5 text-xs text-neutral-500"
      >
        今日读取失败
      </span>
    );
  }

  const info = snapshot.info;
  const ratio = info.limitMicros > 0 ? Math.min(1, info.todayMicros / info.limitMicros) : 0;
  const over = info.todayMicros >= info.limitMicros;
  const tone = over ? 'text-red-400' : ratio > 0.8 ? 'text-amber-400' : 'text-neutral-300';
  const label = projectId ? '今日' : '今日·全部';

  const content = (
    <>
      <span className="text-neutral-500">{label}</span>
      <span className={tone}>{yuan(info.todayMicros)}</span>
      <span className="text-neutral-600">/ {yuan(info.limitMicros)}</span>
      <span className="h-1 w-12 overflow-hidden rounded-full bg-neutral-800">
        <span
          className={`block h-full ${over ? 'bg-red-500' : ratio > 0.8 ? 'bg-amber-500' : 'bg-emerald-600'}`}
          style={{ width: `${Math.round(ratio * 100)}%` }}
        />
      </span>
    </>
  );

  const className =
    'fixed bottom-4 left-4 z-40 flex items-center gap-2 rounded-full border border-neutral-700 bg-neutral-900/95 px-3 py-1.5 text-xs text-neutral-400 hover:border-neutral-500';

  if (!projectId) {
    return (
      <span title={`今日 ${info.todayCalls} 次调用（全部项目）`} className={className}>
        {content}
      </span>
    );
  }

  return (
    <Link
      href={`/projects/${projectId}/cost`}
      title={`今日 ${info.todayCalls} 次调用，点开成本面板`}
      className={className}
    >
      {content}
    </Link>
  );
}
