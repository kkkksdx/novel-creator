import { describe, expect, it } from 'vitest';
import { extractDelta, parseSseFrame } from '@/server/ai/stream';

describe('SSE 解析', () => {
  it('取出 data 负载', () => {
    expect(parseSseFrame('data: {"a":1}')).toBe('{"a":1}');
  });

  it('多行帧只认 data 行', () => {
    expect(parseSseFrame('event: message\ndata: hello')).toBe('hello');
  });

  it('非 data 帧返回 null', () => {
    expect(parseSseFrame(': keep-alive')).toBeNull();
  });
});

describe('增量提取', () => {
  it('取出 delta 文本', () => {
    const payload = JSON.stringify({ choices: [{ delta: { content: '雨停了' } }] });
    expect(extractDelta(payload)).toBe('雨停了');
  });

  it('[DONE] 结束', () => {
    expect(extractDelta('[DONE]')).toBeNull();
  });

  it('空增量返回 null', () => {
    const payload = JSON.stringify({ choices: [{ delta: {} }] });
    expect(extractDelta(payload)).toBeNull();
  });

  it('坏 JSON 不抛错', () => {
    expect(extractDelta('{oops')).toBeNull();
  });
});
