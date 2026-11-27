'use client';

import { useRef, useState } from 'react';
import { countWords, normalizeManuscript, regenerateDecision } from '@/lib/manuscript';
import { saveManuscriptAction } from '@/app/projects/[id]/outline/manuscript-actions';

interface DraftPanelProps {
  projectId: string;
  chapterId: string;
  initialText: string;
  /** 上次落库的是作者手改的稿子，重生成前要确认 */
  initialManual: boolean;
  locked: boolean;
}

type Status = 'idle' | 'streaming' | 'done';

export function DraftPanel({
  projectId,
  chapterId,
  initialText,
  initialManual,
  locked,
}: DraftPanelProps) {
  const [text, setText] = useState(initialText);
  const [manual, setManual] = useState(initialManual);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  /** null 表示不在编辑态；字符串是编辑中的草稿 */
  const [editor, setEditor] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const editing = editor !== null;
  // 编辑态按草稿算，改字时字数跟着动；否则按已落库的正文算
  const words = countWords(editing ? (editor ?? '') : text);

  async function save() {
    if (editor === null || saving) return;
    const next = normalizeManuscript(editor);

    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await saveManuscriptAction({ projectId, chapterId, text: next });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setText(next);
      setManual(next.trim().length > 0);
      setEditor(null);
      setNotice(result.message);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setSaving(false);
    }
  }

  async function run() {
    setConfirming(false);
    setEditor(null);
    setStatus('streaming');
    setError('');
    setNotice('');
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
      // 服务端已把手改标记清掉，新稿子算生成的
      setManual(false);
    } catch (caught) {
      if (caught instanceof Error && caught.name === 'AbortError') {
        setStatus('idle');
        setNotice('已中断，本次内容没有写回');
      } else {
        setError(caught instanceof Error ? caught.message : String(caught));
        setStatus('idle');
      }
    } finally {
      abortRef.current = null;
    }
  }

  /** 重生成会整段覆盖手改的稿子，必须先问一句 */
  function requestGenerate() {
    if (regenerateDecision(text, manual) === 'confirm') {
      setConfirming(true);
      return;
    }
    void run();
  }

  const outlineButton =
    'rounded border border-neutral-700 px-2 py-0.5 text-xs hover:border-neutral-500 disabled:opacity-40';

  return (
    <div className="mb-3 rounded border border-neutral-800 p-2">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-xs text-neutral-400">
          <span>正文 {words > 0 ? `${words} 字` : '未生成'}</span>
          {manual ? (
            <span className="rounded border border-amber-800/60 px-1 text-[11px] text-amber-500">
              已手改
            </span>
          ) : null}
        </span>

        <div className="flex gap-2">
          {locked ? (
            <span className="text-xs text-neutral-600">已锁定，解锁后可改</span>
          ) : editing ? (
            <>
              <button type="button" onClick={save} disabled={saving} className={outlineButton}>
                {saving ? '保存中…' : '保存正文'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditor(null);
                  setError('');
                  setNotice('');
                }}
                disabled={saving}
                className={outlineButton}
              >
                取消
              </button>
            </>
          ) : status === 'streaming' ? (
            <button type="button" onClick={() => abortRef.current?.abort()} className={outlineButton}>
              中断
            </button>
          ) : (
            <>
              <button type="button" onClick={() => setEditor(text)} className={outlineButton}>
                编辑
              </button>
              <button type="button" onClick={requestGenerate} className={outlineButton}>
                {text ? '重新生成正文' : '生成正文'}
              </button>
            </>
          )}
        </div>
      </div>

      {confirming ? (
        <div className="mt-2 rounded border border-amber-800/60 bg-amber-950/20 p-2 text-xs text-amber-200">
          <p>本章正文已手改，重新生成会整段覆盖，覆盖后只能从版本历史回滚。</p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => void run()}
              className="rounded border border-amber-700 px-2 py-0.5 hover:border-amber-500"
            >
              覆盖并生成
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="rounded border border-neutral-700 px-2 py-0.5 hover:border-neutral-500"
            >
              取消
            </button>
          </div>
        </div>
      ) : null}

      {error ? <p className="mt-2 text-xs text-red-400">{error}</p> : null}
      {notice ? <p className="mt-2 text-xs text-neutral-400">{notice}</p> : null}

      {status === 'streaming' ? <p className="mt-2 text-xs text-neutral-600">正在写…</p> : null}

      {editing ? (
        <textarea
          value={editor ?? ''}
          onChange={(event) => setEditor(event.target.value)}
          spellCheck={false}
          className="mt-2 h-72 w-full resize-y rounded bg-neutral-950 p-2 text-sm leading-7 text-neutral-300 outline-none focus:ring-1 focus:ring-neutral-700"
          placeholder="直接改。空行当分段，保存后写回本章。"
        />
      ) : text ? (
        <div className="mt-2 max-h-80 overflow-y-auto whitespace-pre-wrap rounded bg-neutral-950 p-2 text-sm leading-7 text-neutral-300">
          {text}
        </div>
      ) : status !== 'streaming' ? (
        <p className="mt-2 text-xs text-neutral-600">
          生成的正文会写回本章，并进入版本历史。生成后可以自己改字。
        </p>
      ) : null}
    </div>
  );
}
