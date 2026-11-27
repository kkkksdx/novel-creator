import { describe, expect, it } from 'vitest';
import type { Completer } from '@/server/ai/orchestrate';
import type { CompletionResult } from '@/server/ai/gateway';
import {
  arcIssues,
  candidateIssues,
  draftToPremise,
  generateArc,
  generatePremiseCandidates,
} from '@/server/ai/roles/architect';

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

const draft = {
  logline: '旧书店老板在末世里守着一箱书',
  theme: '守住东西的人最后要放弃它',
  antiTheme: '放弃就是背叛',
  protagonist: { want: '保住书', need: '被人记住', flaw: '拒绝改变' },
  antagonist: { want: '烧掉纸', power: '控制配给', whyNow: '下批配额审批' },
  endingDirection: '用书换人',
  tone: '冷峻',
};

const arc = {
  structure: 'three_act',
  turningPoints: {
    inciting: '配额令贴到书店门上，三个月内必须上交所有纸张',
    plotPoint1: '他第一次为保书向巡逻队撒谎，代价是邻居被捕',
    midpoint: '他发现自己保下的书里有一本会害死人的账册',
    allIsLost: '藏书点被烧，他亲手把最后一箱推进火里',
    climax: '他用账册换出邻居，承认自己守的不是书而是人',
  },
  characterArcs: [],
  volumeStakes: [],
};

const brief = {
  profile: 'webnovel' as const,
  genre: '末世',
  logline: draft.logline,
  theme: draft.theme,
  antiTheme: draft.antiTheme,
  protagonistWant: draft.protagonist.want,
  protagonistNeed: draft.protagonist.need,
  protagonistFlaw: draft.protagonist.flaw,
  antagonistWant: draft.antagonist.want,
  antagonistPower: draft.antagonist.power,
};

describe('种子候选', () => {
  it('三个候选通过并保留', async () => {
    const result = await generatePremiseCandidates(
      scripted(JSON.stringify([draft, { ...draft, logline: 'B 方案' }, { ...draft, logline: 'C 方案' }])),
      { ...brief, seed: '一个守书的人' },
    );

    expect(result.status).toBe('ok');
    expect(result.value).toHaveLength(3);
  });

  it('空数组被 schema 拒绝', async () => {
    const result = await generatePremiseCandidates(scripted('[]'), { ...brief, seed: 'x' });
    expect(result.status).toBe('needs_human');
  });

  it('重复候选会被判为问题', () => {
    expect(candidateIssues([draft as never, draft as never])).toHaveLength(1);
    expect(candidateIssues([draft as never, { ...draft, logline: '另一个' } as never])).toHaveLength(0);
  });
});

describe('种子补全', () => {
  it('项目级字段由项目决定，不由模型决定', () => {
    const premise = draftToPremise(draft, { profile: 'literary', genre: '现实', targetWords: 80_000 });
    expect(premise.profile).toBe('literary');
    expect(premise.genre).toBe('现实');
    expect(premise.targetWords).toBe(80_000);
  });
});

describe('故事弧', () => {
  it('合格的故事弧通过', async () => {
    const result = await generateArc(scripted(JSON.stringify(arc)), {
      ...brief,
      endingDirection: draft.endingDirection,
      protagonistFlaw: draft.protagonist.flaw,
    });
    expect(result.status).toBe('ok');
    expect(result.value?.turningPoints.midpoint).toContain('账册');
  });

  it('转折点太短会被挑出来', () => {
    const short = {
      ...arc,
      turningPoints: { ...arc.turningPoints, midpoint: '很惨' },
    };
    const issues = arcIssues(short as never);
    expect(issues.some((i) => i.field === 'turningPoints.midpoint')).toBe(true);
  });

  it('转折点重复会被挑出来', () => {
    const duplicated = {
      ...arc,
      turningPoints: {
        inciting: '同一件事发生了',
        plotPoint1: '同一件事发生了',
        midpoint: '同一件事发生了',
        allIsLost: '同一件事发生了',
        climax: '同一件事发生了',
      },
    };
    const issues = arcIssues(duplicated as never);
    expect(issues.some((i) => i.ruleId === 'ARC-02')).toBe(true);
  });
});
