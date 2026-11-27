import { describe, expect, it } from 'vitest';
import type { Chapter } from '@/domain/schema';
import type { Completer } from '@/server/ai/orchestrate';
import type { CompletionResult } from '@/server/ai/gateway';
import { BeatDraftList, beatIssues, generateBeats, withChapterIndex } from '@/server/ai/roles/beat';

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

const chapter: Chapter = {
  index: 3,
  title: '第一场雨',
  purpose: '主角为护书与巡逻队交涉，交出三天口粮',
  conflict: '巡逻队征收纸张',
  cost: '三天口粮',
  valueShift: { from: '还能撑', to: '撑不住了' },
  hook: '门上留了记号',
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

const beat = (kind: 'scene' | 'sequel', goal: string) => ({
  kind,
  goal,
  conflict: '巡逻队上门',
  outcome: '被迫交出书',
  infoGain: '读者知道配额令是真的',
});

const goodBeats = [beat('scene', '拦住巡逻队'), beat('sequel', '想办法保住书'), beat('scene', '交出一部分书')];

describe('节拍结构校验', () => {
  it('两种节拍交替且收在 scene 上，通过', () => {
    expect(beatIssues(goodBeats)).toHaveLength(0);
  });

  it('全是同一种节拍被挑出', () => {
    const same = [beat('scene', 'a'), beat('scene', 'b'), beat('scene', 'c')];
    expect(beatIssues(same).some((i) => i.ruleId === 'BEAT-01')).toBe(true);
  });

  it('收在 sequel 上被挑出', () => {
    const endsSoft = [beat('scene', 'a'), beat('sequel', 'b')];
    expect(beatIssues(endsSoft).some((i) => i.ruleId === 'BEAT-02')).toBe(true);
  });

  it('注入章节号后成为完整节拍', () => {
    const beats = withChapterIndex(goodBeats, 3);
    expect(beats[0]?.chapterIndex).toBe(3);
  });
});

describe('节拍生成', () => {
  it('合法输出通过', async () => {
    const result = await generateBeats(scripted(JSON.stringify(goodBeats)), chapter);
    expect(result.status).toBe('ok');
    expect(result.value).toHaveLength(3);
  });

  it('少于两个节拍被 schema 拒绝', async () => {
    const result = await generateBeats(scripted(JSON.stringify([beat('scene', '只有一个')])), chapter);
    expect(result.status).toBe('needs_human');
  });

  it('超过五个节拍被拒绝', async () => {
    const tooMany = [...goodBeats, ...goodBeats, beat('scene', 'x')];
    const parsed = BeatDraftList.safeParse(tooMany);
    expect(parsed.success).toBe(false);
  });
});
