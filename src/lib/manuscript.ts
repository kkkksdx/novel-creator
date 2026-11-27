/**
 * 正文的纯逻辑：字数、归一化、「是不是手改的」、重生成前要不要确认。
 * 放这里是为了能单测——界面只负责调用，不自己判断（同 `shortcuts.ts` 的做法）。
 */

export type ManuscriptAuthor = 'human' | 'agent' | null;

export interface ManuscriptMeta {
  text: string;
  /** 不计空白字符的字数，和面板上的「N 字」口径一致 */
  words: number;
  author: ManuscriptAuthor;
}

/** 写作的人按汉字算字数，空白不算 */
export function countWords(text: string): number {
  return text.replace(/\s/g, '').length;
}

/**
 * 只做最小改动：统一换行、去掉首尾空行。
 * 段落之间的空行、缩进、空格外的一切实字符都原样保留——这是作者的稿子。
 */
export function normalizeManuscript(text: string): string {
  return text.replace(/\r\n?/g, '\n').replace(/^\n+/, '').replace(/\s+$/, '');
}

export function readManuscript(payload: Record<string, unknown> | null | undefined): ManuscriptMeta {
  const manuscript = (payload?.manuscript ?? {}) as Record<string, unknown>;
  const text = typeof manuscript.text === 'string' ? manuscript.text : '';
  const author: ManuscriptAuthor =
    manuscript.editedBy === 'human' ? 'human' : manuscript.editedBy === 'agent' ? 'agent' : null;

  return { text, words: countWords(text), author };
}

export type RegenerateDecision = 'run' | 'confirm';

/**
 * 点「重新生成」前先问一句：手改过的稿子会被整段覆盖，不能悄悄发生。
 * 正文为空时没有可覆盖的东西，直接跑。
 */
export function regenerateDecision(text: string, manual: boolean): RegenerateDecision {
  return manual && text.trim().length > 0 ? 'confirm' : 'run';
}
