'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { SHORTCUT_HELP, destinationPath, handleKey, type ShortcutState } from '@/lib/shortcuts';

/** 从 /projects/<id>/... 里取出项目 id；不在项目内返回 null */
function projectIdFromPath(pathname: string): string | null {
  const match = /^\/projects\/([^/]+)/.exec(pathname);
  if (!match || match[1] === 'new') return null;
  return match[1] ?? null;
}

export function Shortcuts() {
  const router = useRouter();
  const pathname = usePathname();
  const projectId = projectIdFromPath(pathname);
  const [helpOpen, setHelpOpen] = useState(false);
  const [state, setState] = useState<ShortcutState>({ pending: false });

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key === 'Escape') {
        setHelpOpen(false);
        setState({ pending: false });
        return;
      }

      const next = handleKey(state, event.key);
      setState(next.state);

      if (next.command.type === 'help') {
        setHelpOpen((open) => !open);
      } else if (next.command.type === 'navigate') {
        // 项目内页面需要 id；不在项目里时只允许「新建项目」
        if (next.command.to !== 'new' && !projectId) return;
        router.push(destinationPath(projectId ?? '', next.command.to));
      }
    }

    function onOpenHelp() {
      setHelpOpen(true);
    }

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('novel:shortcuts', onOpenHelp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('novel:shortcuts', onOpenHelp);
    };
  }, [projectId, router, state]);

  return (
    <>
      <button
        type="button"
        onClick={() => setHelpOpen((open) => !open)}
        className="fixed bottom-4 right-4 z-40 rounded-full border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-xs text-neutral-400 hover:text-neutral-200"
        title="快捷键"
      >
        {state.pending ? 'g …' : '?'}
      </button>

      {helpOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6">
          <div className="w-full max-w-sm rounded-lg border border-neutral-700 bg-neutral-950 p-4">
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-medium">快捷键</h2>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                className="text-xs text-neutral-500 hover:text-neutral-300"
              >
                关闭
              </button>
            </div>
            <dl className="mt-3 space-y-1.5 text-xs">
              {SHORTCUT_HELP.map((item) => (
                <div key={item.keys} className="flex justify-between gap-4">
                  <dt className="text-neutral-500">
                    <kbd className="rounded border border-neutral-700 px-1">{item.keys}</kbd>
                  </dt>
                  <dd className="text-neutral-300">{item.label}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-[11px] text-neutral-600">
              在输入框里打字时不触发。两键组合是为了避开浏览器默认快捷键。
            </p>
          </div>
        </div>
      ) : null}
    </>
  );
}
