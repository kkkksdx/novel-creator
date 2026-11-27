'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';

export type ActionKind = 'beats' | 'review' | 'ledger' | 'repair';

interface ActionButtonProps {
  projectId: string;
  chapterId: string;
  kind: ActionKind;
  label: string;
  className?: string;
}

type State = 'idle' | 'running' | 'error';

/**
 * 长动作按钮：走 SSE，运行中变成「中断」。
 * 中断会 abort 请求，服务端的 request.signal 随之触发，模型调用被取消。
 */
export function ActionButton({ projectId, chapterId, kind, label, className }: ActionButtonProps) {
  const router = useRouter();
  const [state, setState] = useState<State>('idle');
  const [message, setMessage] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  async function start() {
    setState('running');
    setMessage('');

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch('/api/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, chapterId, kind }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const detail = await response.text().catch(() => '');
        throw new Error(detail || '请求失败');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          const line = frame.split('\n').find((l) => l.startsWith('data:'));
          if (!line) continue;
          const payload = JSON.parse(line.slice(5).trim()) as {
            type: string;
            message?: string;
          };
          if (payload.type === 'done') setMessage(payload.message ?? '完成');
          if (payload.type === 'aborted') setMessage(payload.message ?? '已中止');
          if (payload.type === 'error') {
            setMessage(payload.message ?? '出错了');
            setState('error');
          }
        }
      }

      router.refresh();
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        setMessage('已中止，未写入任何改动');
      } else {
        setMessage(error instanceof Error ? error.message : String(error));
        setState('error');
      }
    } finally {
      abortRef.current = null;
      setState((prev) => (prev === 'error' ? 'error' : 'idle'));
    }
  }

  const running = state === 'running';

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={running ? () => abortRef.current?.abort() : start}
        className={
          className ??
          `rounded border px-2 py-0.5 text-xs ${
            running
              ? 'border-amber-700 text-amber-400'
              : 'border-neutral-700 hover:border-neutral-500'
          }`
        }
      >
        {running ? `中断${label}` : label}
      </button>
      {message ? (
        <span className={`text-[11px] ${state === 'error' ? 'text-red-400' : 'text-neutral-500'}`}>
          {message}
        </span>
      ) : null}
    </span>
  );
}
