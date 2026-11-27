'use server';

import { revalidatePath } from 'next/cache';
import { getDb } from '@/server/db/client';
import { saveManuscript } from '@/server/workflows/manuscript';

export interface SaveManuscriptState {
  ok: boolean;
  message: string;
  words: number;
}

/**
 * 正文保存的短操作走 server action（不长于一次写库），
 * 不占 SSE 通道，也不需要额外路由。
 */
export async function saveManuscriptAction(input: {
  projectId: string;
  chapterId: string;
  text: string;
}): Promise<SaveManuscriptState> {
  const projectId = typeof input?.projectId === 'string' ? input.projectId : '';
  const chapterId = typeof input?.chapterId === 'string' ? input.chapterId : '';
  const text = typeof input?.text === 'string' ? input.text : '';
  if (!projectId || !chapterId) return { ok: false, message: '参数缺失', words: 0 };

  const result = await saveManuscript(getDb(), projectId, chapterId, text);
  if (result.ok) revalidatePath(`/projects/${projectId}/outline`);

  return { ok: result.ok, message: result.message, words: result.words };
}
