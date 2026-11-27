import { describe, expect, it } from 'vitest';
import type { Chapter } from '@/domain/schema';
import { safeFileName, toMarkdown } from '@/server/export/markdown';

const chapter = (index: number, over: Partial<Chapter> = {}): Chapter => ({
  index,
  title: `第 ${index} 章标题`,
  purpose: '主角为护书与巡逻队交涉，交出三天口粮',
  conflict: '巡逻队征收纸张',
  cost: '三天口粮',
  valueShift: { from: '还能撑', to: '撑不住了' },
  hook: '门上留了记号',
  hookStrength: 4,
  pov: '陈默',
  time: '入冬第七天',
  place: '旧书店',
  cast: ['陈默'],
  setup: [],
  payoff: [],
  targetWords: 3_000,
  status: 'draft',
  ...over,
});

const base = {
  project: { title: '末世旧书店', profile: 'webnovel' as const, genre: '末世', targetWords: 300_000 },
  premise: null,
  characters: [],
  world: [],
  glossary: [],
  style: [],
  chapters: [],
};

describe('Markdown 导出', () => {
  it('包含标题与基本信息', () => {
    const md = toMarkdown(base);
    expect(md).toContain('# 末世旧书店');
    expect(md).toContain('网文 · 末世');
    expect(md).toContain('300,000 字');
  });

  it('章节按序号排序，不按传入顺序', () => {
    const md = toMarkdown({
      ...base,
      chapters: [
        { chapter: chapter(2), beats: [], manuscript: '', findings: [] },
        { chapter: chapter(1), beats: [], manuscript: '', findings: [] },
      ],
    });
    expect(md.indexOf('第 1 章标题')).toBeLessThan(md.indexOf('第 2 章标题'));
  });

  it('渲染正文、节拍与待处理意见', () => {
    const md = toMarkdown({
      ...base,
      chapters: [
        {
          chapter: chapter(1),
          beats: [
            {
              chapterIndex: 1,
              kind: 'scene',
              goal: '拦住巡逻队',
              conflict: '对方要搜屋',
              outcome: '被迫开门',
              infoGain: '配额令是真的',
            },
          ],
          manuscript: '雨水砸在青石板上。',
          findings: [{ category: '节奏', severity: 'warn', issue: '动作太密', quote: '雨水砸在青石板上' }],
        },
      ],
    });

    expect(md).toContain('**节拍**');
    expect(md).toContain('拦住巡逻队');
    expect(md).toContain('**待处理意见**');
    expect(md).toContain('动作太密');
    expect(md).toContain('雨水砸在青石板上。');
  });

  it('空章节给出明确提示', () => {
    expect(toMarkdown(base)).toContain('（还没有章节）');
  });

  it('姓名里的非法字符被替换', () => {
    expect(safeFileName('末世/旧书:店')).toBe('末世_旧书_店.md');
    expect(safeFileName('')).toBe('未命名.md');
  });
});
