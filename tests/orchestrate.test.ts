import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { extractJson, generate, mergeWhitelist } from '@/server/ai/orchestrate';
import type { Completer } from '@/server/ai/orchestrate';
import type { CompletionResult } from '@/server/ai/gateway';

const Schema = z.object({ purpose: z.string(), title: z.string() });
type Draft = z.infer<typeof Schema>;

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
  return async () => {
    const content = contents[Math.min(index, contents.length - 1)]!;
    index += 1;
    return reply(content);
  };
};

/** 目的太短就算违规，且只允许改 purpose */
const validate = (draft: Draft) =>
  draft.purpose.length >= 5
    ? []
    : [{ ruleId: 'R03', message: 'purpose 太短', field: 'purpose' }];

const prompt = {
  id: 'test',
  version: 'test/v1',
  build: () => [{ role: 'user' as const, content: '写一章' }],
};

describe('JSON 提取', () => {
  it('剥掉 Markdown 代码块', () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });

  it('非法 JSON 抛错', () => {
    expect(() => extractJson('不是 JSON')).toThrow();
  });
});

describe('白名单合并', () => {
  it('只接受白名单字段，其余回落原值', () => {
    const merged = mergeWhitelist(
      { purpose: '旧', title: '原标题' },
      { purpose: '新', title: '偷改的标题' },
      ['purpose'],
    );
    expect(merged).toEqual({ purpose: '新', title: '原标题' });
  });
});

describe('修复循环', () => {
  it('一次通过不触发修复', async () => {
    const result = await generate(
      scripted('{"purpose":"足够长的目的描述","title":"第一章"}'),
      { role: 'outliner', prompt, input: null, schema: Schema, validate },
    );

    expect(result.status).toBe('ok');
    expect(result.attempts).toBe(1);
  });

  it('修复后通过，且被篡改的非白名单字段会回滚', async () => {
    const result = await generate(
      scripted(
        '{"purpose":"短","title":"原标题"}',
        '{"purpose":"足够长的目的描述","title":"偷改的标题"}',
      ),
      { role: 'outliner', prompt, input: null, schema: Schema, validate },
    );

    expect(result.status).toBe('repaired');
    expect(result.attempts).toBe(2);
    expect(result.value?.purpose).toBe('足够长的目的描述');
    // 关键：标题不在白名单里，必须保持原值
    expect(result.value?.title).toBe('原标题');
  });

  it('两次都不合格就交给人，不无限重试', async () => {
    const result = await generate(scripted('{"purpose":"短","title":"A"}'), {
      role: 'outliner',
      prompt,
      input: null,
      schema: Schema,
      validate,
    });

    expect(result.status).toBe('needs_human');
    expect(result.attempts).toBe(2);
    expect(result.issues[0]?.ruleId).toBe('R03');
  });

  it('maxRepairs=0 时不重试', async () => {
    const result = await generate(scripted('{"purpose":"短","title":"A"}'), {
      role: 'outliner',
      prompt,
      input: null,
      schema: Schema,
      validate,
      maxRepairs: 0,
    });

    expect(result.status).toBe('needs_human');
    expect(result.attempts).toBe(1);
  });

  it('JSON 解析失败也能走修复', async () => {
    const result = await generate(
      scripted('抱歉我不会', '{"purpose":"足够长的目的描述","title":"第一章"}'),
      { role: 'outliner', prompt, input: null, schema: Schema, validate },
    );

    expect(result.status).toBe('repaired');
    expect(result.issues).toEqual([]);
  });

  it('结构性问题没有可修字段时直接交人', async () => {
    const result = await generate(scripted('{"purpose":123}'), {
      role: 'outliner',
      prompt,
      input: null,
      schema: Schema,
      validate,
    });

    expect(result.status).toBe('needs_human');
    expect(result.attempts).toBe(1);
  });
});
