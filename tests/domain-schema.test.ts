import { describe, expect, it } from 'vitest';
import {
  Arc,
  ChapterBase,
  Foreshadow,
  Premise,
  chapterSchemaFor,
  parseOutlinePayload,
} from '@/domain/schema';

const premise = {
  profile: 'webnovel' as const,
  genre: '末世',
  logline: '旧书店老板在末世里守着一箱书',
  theme: '守住东西的人最后要放弃它',
  antiTheme: '放弃就是背叛',
  protagonist: { want: '保住书', need: '被人记住', flaw: '拒绝改变' },
  antagonist: { want: '烧掉纸', power: '控制配给', whyNow: '下批配额审批' },
  endingDirection: '用书换人',
  tone: '冷峻',
  targetWords: 100_000,
};

const chapter = {
  index: 1,
  title: '第一场雨',
  purpose: '主角为护书与巡逻队起冲突，第一次付出现金代价',
  conflict: '巡逻队要征收纸张',
  cost: '交出三天口粮',
  valueShift: { from: '还能守住', to: '守不住了' },
  hook: '巡逻队留下了记号',
  hookStrength: 4,
  beatType: '虐点' as const,
  pov: '陈默',
  time: '入冬第七天夜里',
  place: '旧书店',
  cast: ['陈默'],
  targetWords: 3_000,
};

describe('Premise', () => {
  it('合法种子通过', () => {
    expect(Premise.safeParse(premise).success).toBe(true);
  });

  it('缺关键字段被拒', () => {
    const broken = { ...premise, theme: '' };
    expect(Premise.safeParse(broken).success).toBe(false);
  });
});

describe('Chapter', () => {
  it('价值转折前后相同被拒', () => {
    const broken = { ...chapter, valueShift: { from: '一样', to: '一样' } };
    expect(ChapterBase.safeParse(broken).success).toBe(false);
  });

  it('登场角色不能为空', () => {
    expect(ChapterBase.safeParse({ ...chapter, cast: [] }).success).toBe(false);
  });

  it('文学向拒绝爽点字段', () => {
    const result = chapterSchemaFor('literary').safeParse(chapter);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path[0] === 'hookStrength')).toBe(true);
    }
  });

  it('文学向在删掉爽点字段后通过', () => {
    const literary = { ...chapter, hookStrength: undefined, beatType: undefined };
    expect(chapterSchemaFor('literary').safeParse(literary).success).toBe(true);
  });
});

describe('Foreshadow', () => {
  it('回收早于埋设被拒', () => {
    const broken = { id: 'f1', name: '断笔', setupChapter: 5, payoffChapter: 3, status: 'open' };
    expect(Foreshadow.safeParse(broken).success).toBe(false);
  });

  it('允许尚未回收', () => {
    const open = { id: 'f1', name: '断笔', setupChapter: 5, payoffChapter: null, status: 'open' };
    expect(Foreshadow.safeParse(open).success).toBe(true);
  });
});

describe('Arc 与统一入口', () => {
  it('故事弧最小形态通过', () => {
    const arc = {
      structure: 'three_act',
      turningPoints: {
        inciting: '配额通知',
        plotPoint1: '第一次冲突',
        midpoint: '书被烧一半',
        allIsLost: '藏书点暴露',
        climax: '用书换人',
      },
    };
    expect(Arc.safeParse(arc).success).toBe(true);
  });

  it('parseOutlinePayload 按 level 分派', () => {
    const ok = parseOutlinePayload('chapter', chapter, 'webnovel');
    expect(ok.level).toBe('chapter');

    expect(() => parseOutlinePayload('chapter', chapter, 'literary')).toThrow();
    expect(() => parseOutlinePayload('arc', chapter)).toThrow();
  });
});
