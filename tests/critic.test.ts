import { describe, expect, it } from 'vitest';
import type { Completer } from '@/server/ai/orchestrate';
import type { CompletionResult } from '@/server/ai/gateway';
import { ReviewFindingDraft, reviewIssues } from '@/domain/review';
import { generateReview } from '@/server/ai/roles/critic';

const reply = (content: string): CompletionResult => ({
  content,
  model: 'fake',
  tokensIn: 1,
  tokensOut: 1,
  costMicros: 1,
  durationMs: 1,
});

const scripted = (...contents: string[]): Completer => {
  let index = 0;
  return async () => reply(contents[Math.min(index++, contents.length - 1)]!);
};

const text = '雨水砸在青石板上。他把书塞进怀里，数了数硬币，够三天干粮。远处传来一声闷响。';

const finding = {
  category: '节奏' as const,
  severity: 'warn' as const,
  quote: '他把书塞进怀里',
  issue: '这一段连续三个动作，没有给读者喘息',
  suggestion: '在动作之间插一句环境描写，把节奏拉开',
};

describe('审校意见结构', () => {
  it('合法意见通过', () => {
    expect(ReviewFindingDraft.safeParse(finding).success).toBe(true);
  });

  it('空的 issue 被拒', () => {
    expect(ReviewFindingDraft.safeParse({ ...finding, issue: '' }).success).toBe(false);
  });

  it('非法 category 被拒', () => {
    expect(ReviewFindingDraft.safeParse({ ...finding, category: '文笔' }).success).toBe(false);
  });
});

describe('引用必须来自原文', () => {
  it('真实引用不报问题', () => {
    expect(reviewIssues([finding], text)).toHaveLength(0);
  });

  it('编造的引用被挑出', () => {
    const fabricated = { ...finding, quote: '他数了数口袋里的金币' };
    const issues = reviewIssues([fabricated], text);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.ruleId).toBe('REV-01');
  });

  it('忽略空白差异', () => {
    const spaced = { ...finding, quote: '他把书 塞进怀里' };
    expect(reviewIssues([spaced], text)).toHaveLength(0);
  });
});

describe('审校生成', () => {
  it('合法输出通过', async () => {
    const result = await generateReview(scripted(JSON.stringify([finding])), {
      chapterIndex: 1,
      draftText: text,
    });
    expect(result.status).toBe('ok');
    expect(result.value).toHaveLength(1);
  });

  it('没有问题时接受空数组', async () => {
    const result = await generateReview(scripted('[]'), { chapterIndex: 1, draftText: text });
    expect(result.status).toBe('ok');
    expect(result.value).toEqual([]);
  });

  it('编造引用会触发一次修复，修不好就交人', async () => {
    const fabricated = JSON.stringify([{ ...finding, quote: '不存在的句子' }]);
    const result = await generateReview(scripted(fabricated), {
      chapterIndex: 1,
      draftText: text,
    });
    expect(result.status).toBe('needs_human');
    expect(result.issues[0]?.ruleId).toBe('REV-01');
  });
});
