import { describe, expect, it } from 'vitest';
import { hasUnresolvedPlaceholder, prompts, render } from '@/server/ai/prompts';

const brief = {
  profile: 'webnovel' as const,
  genre: '末世',
  logline: '旧书店老板在末世里守着一箱书',
  theme: '守住东西的人最后要放弃它',
  antiTheme: '放弃就是背叛',
  protagonistWant: '保住书',
  protagonistNeed: '被人记住',
  protagonistFlaw: '拒绝改变',
  antagonistWant: '烧掉纸',
  antagonistPower: '控制配给',
};

const join = (messages: Array<{ content: string }>) => messages.map((m) => m.content).join('\n');

describe('模板渲染', () => {
  it('缺变量直接报错，不静默留空', () => {
    expect(() => render('你好 {{name}}', {})).toThrow('提示词变量缺失：name');
  });

  it('替换后不留占位符', () => {
    expect(hasUnresolvedPlaceholder(render('{{a}}-{{b}}', { a: '1', b: '2' }))).toBe(false);
  });
});

describe('提示词仓库', () => {
  it('每个提示词都有 id 与版本号', () => {
    for (const spec of Object.values(prompts)) {
      expect(spec.id.length).toBeGreaterThan(0);
      expect(spec.version).toMatch(/\//);
    }
  });

  it('章节提示词带齐上下文与档位规则', () => {
    const text = join(
      prompts.chapter.build({
        ...brief,
        arcTurningPoints: '激励事件：配额通知',
        recentChapters: '第 1 章：巡逻队上门',
        volumeSummary: '第一卷：守住书店',
        openForeshadows: '断笔（第 2 章埋）',
        index: 3,
        arcStage: '第一情节点之后',
      }),
    );

    expect(text).toContain('第 3 章');
    expect(text).toContain('配额通知');
    expect(text).toContain('断笔');
    expect(text).toContain('hookStrength');
    expect(hasUnresolvedPlaceholder(text)).toBe(false);
  });

  it('文学向不出现 hookStrength 自评要求', () => {
    const text = join(
      prompts.chapter.build({
        ...brief,
        profile: 'literary',
        arcTurningPoints: '—',
        recentChapters: '',
        volumeSummary: '',
        openForeshadows: '',
        index: 1,
        arcStage: '开端',
      }),
    );
    expect(text).not.toContain('hookStrength 自评 1-5');
    expect(text).toContain('语言质感');
  });

  it('修复提示词点明白名单字段', () => {
    const text = join(
      prompts.repair.build({
        failedRules: ['R03 章节目的太短'],
        whitelistFields: ['purpose'],
        previous: '{"purpose":""}',
      }),
    );
    expect(text).toContain('R03');
    expect(text).toContain('purpose');
    expect(text).toContain('一个字符都不要动');
  });
});
