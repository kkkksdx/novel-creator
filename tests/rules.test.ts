import { describe, expect, it } from 'vitest';
import { runRules, rulesFor } from '@/domain/rules';
import type { RuleContext } from '@/domain/rules';
import type { Chapter, Premise } from '@/domain/schema';

const premise: Premise = {
  profile: 'webnovel',
  genre: '末世',
  logline: '旧书店老板在末世里守着一箱书',
  theme: '守住东西的人最后要放弃它',
  antiTheme: '放弃就是背叛',
  protagonist: { want: '保住书', need: '被人记住', flaw: '拒绝改变' },
  antagonist: { want: '烧掉纸', power: '控制配给', whyNow: '下批配额审批' },
  endingDirection: '用书换人',
  tone: '冷峻',
  targetWords: 30_000,
};

const chapter = (index: number, over: Partial<Chapter> = {}): Chapter => ({
  index,
  title: `第 ${index} 章`,
  purpose: `主角在第 ${index} 章为护书与巡逻队交涉，付出钱或物的代价`,
  conflict: '巡逻队征收纸张',
  cost: '三天口粮',
  valueShift: { from: '还能撑', to: '撑不住了' },
  hook: '巡逻队在门上留了记号',
  hookStrength: 4,
  beatType: '虐点',
  pov: '陈默',
  time: `入冬第 ${index} 天`,
  place: '旧书店',
  cast: ['陈默'],
  setup: [],
  payoff: [],
  targetWords: 3_000,
  status: 'draft',
  ...over,
});

function baseCtx(over: Partial<RuleContext> = {}): RuleContext {
  return {
    profile: 'webnovel',
    premise,
    arc: {
      structure: 'three_act',
      turningPoints: {
        inciting: '配额通知',
        plotPoint1: '第一次冲突',
        midpoint: '书被烧一半',
        allIsLost: '藏书点暴露',
        climax: '用书换人',
      },
      characterArcs: [{ characterId: 'c1', at25: '还能撑', at50: '动摇', at75: '准备放弃' }],
      volumeStakes: [],
    },
    chapters: Array.from({ length: 10 }, (_, i) => chapter(i + 1, { setup: [2, 5].includes(i + 1) ? ['f1'] : [] })),
    foreshadows: [
      { id: 'f1', name: '断笔', setupChapter: 2, payoffChapter: 8, status: 'paid', note: '' },
    ],
    characters: [
      { id: 'c1', name: '陈默', role: 'protagonist' },
      { id: 'c2', name: '老周', role: 'antagonist' },
    ],
    glossary: ['陈默', '老周'],
    ...over,
  };
}

const has = (ctx: RuleContext, ruleId: string) => runRules(ctx).some((f) => f.ruleId === ruleId);

describe('规则注册表', () => {
  it('文学向不跑网文专属规则', () => {
    const webnovel = rulesFor('webnovel').map((r) => r.id);
    const literary = rulesFor('literary').map((r) => r.id);
    expect(webnovel).toContain('R07');
    expect(literary).not.toContain('R07');
    expect(literary).toContain('R01');
  });

  it('基线数据不产生任何 error', () => {
    const errors = runRules(baseCtx()).filter((f) => f.severity === 'error');
    expect(errors).toEqual([]);
  });
});

describe('R01 伏笔闭环', () => {
  it('未回收被拒', () => {
    const ctx = baseCtx({
      foreshadows: [{ id: 'f1', name: '断笔', setupChapter: 2, payoffChapter: null, status: 'open', note: '' }],
    });
    expect(has(ctx, 'R01')).toBe(true);
  });

  it('已回收通过', () => {
    expect(has(baseCtx(), 'R01')).toBe(false);
  });
});

describe('R02 / R03 / R05', () => {
  it('价值转折相同报错', () => {
    expect(has(baseCtx({ chapters: [chapter(1, { valueShift: { from: 'X', to: 'X' } })] }), 'R02')).toBe(true);
  });

  it('purpose 过短报错', () => {
    expect(has(baseCtx({ chapters: [chapter(1, { purpose: '主角成长了' })] }), 'R03')).toBe(true);
  });

  it('POV 不在场报错', () => {
    expect(has(baseCtx({ chapters: [chapter(1, { pov: '老周' })] }), 'R05')).toBe(true);
  });
});

describe('R04 / R10 圣经一致性', () => {
  it('未登记角色报错', () => {
    expect(has(baseCtx({ chapters: [chapter(1, { cast: ['陈默', '神秘人'] })] }), 'R04')).toBe(true);
  });

  it('没有角色数据时跳过而不是误报', () => {
    expect(has(baseCtx({ characters: undefined, chapters: [chapter(1, { cast: ['任何人'] })] }), 'R04')).toBe(
      false,
    );
  });

  it('术语表缺项只给警告', () => {
    const ctx = baseCtx({ glossary: ['陈默'], chapters: [chapter(1, { cast: ['陈默', '老周'] })] });
    const findings = runRules(ctx).filter((f) => f.ruleId === 'R10');
    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe('warn');
  });
});

describe('R06 / R07 黄金三章', () => {
  it('第一章没有主角报错', () => {
    expect(has(baseCtx({ chapters: [chapter(1, { cast: ['老周'], pov: '老周' })] }), 'R06')).toBe(true);
  });

  it('文学向不跑 R06', () => {
    const ctx = baseCtx({
      profile: 'literary',
      premise: { ...premise, profile: 'literary' },
      chapters: [chapter(1, { cast: ['老周'], pov: '老周' })],
    });
    expect(has(ctx, 'R06')).toBe(false);
  });

  it('前三章钩子不足报错', () => {
    expect(has(baseCtx({ chapters: [chapter(1, { hookStrength: 2 })] }), 'R07')).toBe(true);
  });
});

describe('R08 / R09 节奏', () => {
  it('连续两章疲软给警告', () => {
    const chapters = [chapter(1, { hookStrength: 4 }), chapter(2, { hookStrength: 2 }), chapter(3, { hookStrength: 2 })];
    expect(has(baseCtx({ chapters }), 'R08')).toBe(true);
  });

  it('连续三章铺垫给警告', () => {
    const chapters = [1, 2, 3].map((i) => chapter(i, { beatType: '铺垫' as const }));
    expect(has(baseCtx({ chapters }), 'R09')).toBe(true);
  });
});

describe('R11 序号连续', () => {
  it('跳号报警告', () => {
    const chapters = [chapter(1), chapter(3)];
    expect(has(baseCtx({ chapters }), 'R11')).toBe(true);
  });
});

describe('R12 角色弧线节点', () => {
  it('角色缺席节点给警告', () => {
    const ctx = baseCtx();
    ctx.arc = { ...ctx.arc!, characterArcs: [{ characterId: 'c2', at25: 'a', at50: 'b', at75: 'c' }] };
    expect(has(ctx, 'R12')).toBe(true);
  });
});

describe('R13 重复检测', () => {
  it('注入相似度后触发', () => {
    expect(has(baseCtx({ similarity: () => 0.95 }), 'R13')).toBe(true);
  });

  it('没有相似度函数时跳过', () => {
    expect(has(baseCtx(), 'R13')).toBe(false);
  });

  it('默认阈值 0.80：轻微相似不报，高度相似才报', () => {
    expect(has(baseCtx({ similarity: () => 0.7 }), 'R13')).toBe(false);
    expect(has(baseCtx({ similarity: () => 0.85 }), 'R13')).toBe(true);
  });

  it('阈值可被上下文覆盖', () => {
    const strict = baseCtx({ similarity: () => 0.7, duplicateThreshold: 0.65 });
    expect(has(strict, 'R13')).toBe(true);
  });
});

describe('R14 / R15 量与预算', () => {
  it('十章内伏笔不足给提示', () => {
    const chapters = Array.from({ length: 10 }, (_, i) => chapter(i + 1, { setup: [] }));
    const findings = runRules(baseCtx({ chapters })).filter((f) => f.ruleId === 'R14');
    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe('info');
  });

  it('字数偏差过大给警告', () => {
    expect(has(baseCtx({ premise: { ...premise, targetWords: 100_000 } }), 'R15')).toBe(true);
  });
});
