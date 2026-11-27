import { describe, expect, it } from 'vitest';
import type { Chapter } from '@/domain/schema';
import type { Completer } from '@/server/ai/orchestrate';
import type { CompletionResult } from '@/server/ai/gateway';
import { repairChapter } from '@/server/ai/repair';

const reply = (content: string): CompletionResult => ({
  content,
  model: 'fake',
  tokensIn: 10,
  tokensOut: 10,
  costMicros: 1,
  durationMs: 1,
});

const scripted = (...contents: string[]): Completer => {
  let index = 0;
  return async () => reply(contents[Math.min(index++, contents.length - 1)]!);
};

const bad: Chapter = {
  index: 1,
  title: '原标题',
  purpose: '短',
  conflict: '征收',
  cost: '口粮',
  valueShift: { from: 'A', to: 'B' },
  hook: '记号',
  hookStrength: 4,
  beatType: '虐点',
  pov: '陈默',
  time: '入冬',
  place: '书店',
  cast: ['陈默'],
  setup: [],
  payoff: [],
  targetWords: 3_000,
  status: 'draft',
};

const validate = (chapter: Chapter) =>
  chapter.purpose.length >= 5 ? [] : [{ ruleId: 'R03', message: 'purpose 太短', field: 'purpose' }];

describe('一键修', () => {
  it('修好后返回新章节，且非白名单字段保持原值', async () => {
    const result = await repairChapter(
      scripted(
        JSON.stringify({ ...bad, purpose: '主角为护书与巡逻队交涉，交出三天口粮', title: '偷改标题' }),
      ),
      { chapter: bad, issues: validate(bad), validate },
    );

    expect(result.status).toBe('repaired');
    expect(result.chapter?.purpose).toContain('巡逻队');
    expect(result.chapter?.title).toBe('原标题');
  });

  it('模型返回非 JSON 时如实交回人工', async () => {
    const result = await repairChapter(scripted('我不会'), {
      chapter: bad,
      issues: validate(bad),
      validate,
    });

    expect(result.status).toBe('needs_human');
    expect(result.issues).toHaveLength(1);
  });

  it('修完仍不合格时不假装成功', async () => {
    const result = await repairChapter(scripted(JSON.stringify({ ...bad, purpose: '还是短' })), {
      chapter: bad,
      issues: validate(bad),
      validate,
    });

    expect(result.status).toBe('needs_human');
  });

  it('没有问题时直接返回原章节，不调用模型', async () => {
    let called = 0;
    const complete: Completer = async () => {
      called += 1;
      return reply('{}');
    };

    const good: Chapter = { ...bad, purpose: '主角为护书与巡逻队交涉，交出三天口粮' };
    const result = await repairChapter(complete, { chapter: good, issues: [], validate });

    expect(result.status).toBe('repaired');
    expect(called).toBe(0);
  });

  it('结构性问题没有可修字段时直接交人', async () => {
    const result = await repairChapter(scripted('{}'), {
      chapter: bad,
      issues: [{ ruleId: 'SCHEMA', message: '结构不对' }],
      validate,
    });

    expect(result.status).toBe('needs_human');
  });
});
