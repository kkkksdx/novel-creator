'use client';

import { usePathname } from 'next/navigation';
import { useState } from 'react';

const ROWS: Array<{ label: string; value: string }> = [
  { label: '环境', value: '开发' },
  { label: '打包器', value: 'Turbopack' },
];

/** 开发期指示器：替代 Next 自带的英文版，只在此模式下渲染 */
export function DevIndicator() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);

  if (process.env.NODE_ENV !== 'development') return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 select-none text-left">
      {open ? (
        <div className="mb-2 w-72 overflow-hidden rounded-lg border border-neutral-700 bg-neutral-900 shadow-xl">
          <dl className="divide-y divide-neutral-800">
            <div className="flex items-center justify-between px-4 py-3 text-sm">
              <dt className="text-neutral-300">路由</dt>
              <dd className="max-w-[9rem] truncate font-mono text-xs text-neutral-400" title={pathname}>
                {pathname}
              </dd>
            </div>
            {ROWS.map((row) => (
              <div key={row.label} className="flex items-center justify-between px-4 py-3 text-sm">
                <dt className="text-neutral-300">{row.label}</dt>
                <dd className="text-neutral-400">{row.value}</dd>
              </div>
            ))}
          </dl>

          <button
            type="button"
            onClick={() => setShowPrefs((value) => !value)}
            className="flex w-full items-center justify-between border-t border-neutral-800 px-4 py-3 text-sm text-neutral-300 hover:bg-neutral-800/50"
          >
            <span>偏好设置</span>
            <span className="text-neutral-500">{showPrefs ? '收起' : '展开'}</span>
          </button>

          {showPrefs ? (
            <div className="space-y-2 border-t border-neutral-800 px-4 py-3">
              <button
                type="button"
                onClick={() => {
                  window.dispatchEvent(new CustomEvent('novel:shortcuts'));
                  setOpen(false);
                }}
                className="w-full rounded border border-neutral-700 px-2 py-1.5 text-xs text-neutral-300 hover:border-neutral-500"
              >
                查看快捷键
              </button>
              <p className="text-[11px] leading-5 text-neutral-500">
                这里只放开发期用得上的东西。Next 自带的指示器是英文硬编码，已关闭。
              </p>
            </div>
          ) : null}
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        title="开发指示器"
        className="flex h-10 w-10 items-center justify-center rounded-full border border-neutral-700 bg-neutral-100 text-sm font-semibold text-neutral-900 hover:bg-white"
      >
        开
      </button>
    </div>
  );
}
