'use client';

import { useRef, useState } from 'react';

interface DraftPanelProps {
  projectId: string;
  chapterId: string;
  initialText: string;
}

type Status = 'idle' | 'streaming' | 'done';

export function DraftPanel({ projectId, chapterId, initialText }: DraftPanelProps) {
  const [text, setText] = useState(initialText);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const words = text.replace(/\s/g, '').length;

  async function start() {
    setStatus('streaming');
    setError('');
    setText('');

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch('/api/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, chapterId }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const detail = await response.json().catch(() => ({ error: '请求失败' }));
        throw new Error(detail.error ?? '请求失败');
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
            delta?: string;
            error?: string;
            done?: boolean;
            words?: number;
          };
          if (payload.delta) setText((prev) => prev + payload.delta);
          if (payload.error) setError(payload.error);
        }
      }

      setStatus('done');
    } catch (caught) {
      if (caught instanceof Error && caught.name === 'AbortError') {
        setStatus('idle');
      } else {
        setError(caught instanceof Error ? caught.message : String(caught));
        setStatus('idle');
      }
    } finally {
      abortRef.current = null;
    }
  }

  return (
    <div className="mb-3 rounded border border-neutral-800 p-2">
      <div className="flex items-center justify-between">
        <span className="text-xs text-neutral-400">
          正文 {words > 0 ? `${words} 字` : '未生成'}
        </span>
        <div className="flex gap-2">
          {status === 'streaming' ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="rounded border border-neutral-700 px-2 py-0.5 text-xs hover:border-neutral-500"
            >
              中断
            </button>
          ) : (
            <button
              type="button"
              onClick={start}
              className="rounded border border-neutral-700 px-2 py-0.5 text-xs hover:border-neutral-500"
            >
              {text ? '重新生成正文' : '生成正文'}
            </button>
          )}
        </div>
      </div>

      {error ? <p className="mt-2 text-xs text-red-400">{error}</p> : null}

      {status === 'streaming' ? (
        <p className="mt-2 text-xs text-neutral-600">正在写…</p>
      ) : null}

      {text ? (
        <div className="mt-2 max-h-80 overflow-y-auto whitespace-pre-wrap rounded bg-neutral-950 p-2 text-sm leading-7 text-neutral-300">
          {text}
        </div>
      ) : status !== 'streaming' ? (
        <p className="mt-2 text-xs text-neutral-600">
          生成的正文会写回本章，并进入版本历史。
        </p>
      ) : null}
    </div>
  );
}
