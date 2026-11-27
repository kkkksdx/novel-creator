import { z } from 'zod';

export const ReviewCategory = z.enum(['节奏', '逻辑', '文风', '毒点', '连续性']);
export type ReviewCategory = z.infer<typeof ReviewCategory>;

export const ReviewSeverity = z.enum(['error', 'warn', 'info']);
export type ReviewSeverity = z.infer<typeof ReviewSeverity>;

export const ReviewStatus = z.enum(['open', 'fixed', 'ignored']);
export type ReviewStatus = z.infer<typeof ReviewStatus>;

/** 审校产出的一类意见；quote 必须来自正文原文 */
export const ReviewFindingDraft = z.object({
  category: ReviewCategory,
  severity: ReviewSeverity,
  quote: z.string().trim().max(200).default(''),
  issue: z.string().trim().min(1, '问题描述不能为空').max(300),
  suggestion: z.string().trim().max(300).default(''),
});
export type ReviewFindingDraft = z.infer<typeof ReviewFindingDraft>;

export const ReviewFindingDraftList = z.array(ReviewFindingDraft).max(12);
export type ReviewFindingDraftList = z.infer<typeof ReviewFindingDraftList>;

const normalize = (text: string) => text.replace(/\s/g, '');

/**
 * 防止模型编造原文：quote 必须能在正文里找到。
 * 找不到的意见不丢弃，标成「引用不实」交给人判断。
 */
export function reviewIssues(findings: ReviewFindingDraft[], text: string): {
  ruleId: string;
  message: string;
  field?: string;
}[] {
  const haystack = normalize(text);
  return findings
    .filter((finding) => finding.quote && !haystack.includes(normalize(finding.quote)))
    .map((finding, index) => ({
      ruleId: 'REV-01',
      message: `第 ${index + 1} 条意见引用了原文中不存在的内容：「${finding.quote.slice(0, 20)}」`,
      field: 'quote',
    }));
}
