'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  SHORTCUT_HELP,
  destinationPath,
  handleKey,
  type ShortcutState,
} from '@/lib/shortcuts';

export function Shortcuts({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [helpOpen, setHelpOpen] = useState(false);
  const [state, setState] = useState<ShortcutState>({ pending: false });

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      // 在输入框里打字不触发快捷键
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
        router.push(destinationPath(projectId, next.command.to));
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [projectId, router, state]);

  return (
    <>
      <button
        type="button"
        onClick={() => setHelpOpen((open) => !open)}
        className="fixed bottom-4 right-4 rounded-full border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-xs text-neutral-400 hover:text-neutral-200"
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
