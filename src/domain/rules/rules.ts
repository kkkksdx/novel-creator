import type { Chapter } from '../schema';
import type { Rule, RuleContext, RuleFinding, Severity } from './types';
import { R13_DUPLICATE_THRESHOLD } from './thresholds';

/** 连续区间判定：返回满足条件的起始下标 */
function runs<T>(items: T[], predicate: (item: T) => boolean, minLength: number): number[] {
  const starts: number[] = [];
  let count = 0;
  items.forEach((item, i) => {
    if (predicate(item)) {
      count += 1;
      if (count === minLength) starts.push(i - minLength + 1);
    } else {
      count = 0;
    }
  });
  return starts;
}

const at = (
  ruleId: string,
  chapter: Chapter,
  message: string,
  field: string,
  fixHint?: string,
  severity: Severity = 'error',
): RuleFinding => ({
  ruleId,
  severity,
  message,
  ref: { kind: 'chapter', index: chapter.index },
  field,
  fixHint,
});

/* ------------------------------ R01 ------------------------------ */

const R01: Rule = {
  id: 'R01',
  title: '伏笔必须闭环',
  severity: 'error',
  profiles: 'all',
  run: ({ foreshadows }) =>
    foreshadows.flatMap((f) => {
      if (f.status === 'abandoned') return [];
      const base = {
        ruleId: 'R01',
        severity: 'error' as const,
        ref: { kind: 'foreshadow' as const, id: f.id },
        field: 'payoffChapter',
      };
      if (f.payoffChapter === null) {
        return [
          {
            ...base,
            message: `伏笔「${f.name}」在第 ${f.setupChapter} 章埋下，但没有回收章`,
            fixHint: '补一个回收章，或把它标为 abandoned',
          },
        ];
      }
      if (f.payoffChapter < f.setupChapter) {
        return [
          { ...base, message: `伏笔「${f.name}」回收章（${f.payoffChapter}）早于埋设章（${f.setupChapter}）` },
        ];
      }
      return [];
    }),
};

/* ------------------------------ R02 ------------------------------ */

const R02: Rule = {
  id: 'R02',
  title: '章节必须有价值转折',
  severity: 'error',
  profiles: 'all',
  run: ({ chapters }) =>
    chapters
      .filter((c) => c.valueShift.from === c.valueShift.to)
      .map((c) => at('R02', c, `第 ${c.index} 章的价值转折前后相同：「${c.valueShift.from}」`, 'valueShift')),
};

/* ------------------------------ R03 ------------------------------ */

const R03: Rule = {
  id: 'R03',
  title: '章节目的不能是形容词式总结',
  severity: 'error',
  profiles: 'all',
  run: ({ chapters }) =>
    chapters
      .filter((c) => c.purpose.trim().length < 15)
      .map((c) => at('R03', c, `第 ${c.index} 章的 purpose 太短（${c.purpose.trim().length} 字），要写“发生了什么”`, 'purpose')), 
};

/* ------------------------------ R04 ------------------------------ */

const R04: Rule = {
  id: 'R04',
  title: '出场角色必须在圣经中登记',
  severity: 'error',
  profiles: 'all',
  run: ({ chapters, characters }) => {
    if (!characters?.length) return [];
    const known = new Set(characters.flatMap((c) => [c.id, c.name]));
    return chapters.flatMap((c) =>
      c.cast
        .filter((name) => !known.has(name))
        .map((name) => at('R04', c, `第 ${c.index} 章的「${name}」不在故事圣经里`, 'cast', '先在圣经中创建该角色')),
    );
  },
};

/* ------------------------------ R05 ------------------------------ */

const R05: Rule = {
  id: 'R05',
  title: 'POV 必须在本章登场',
  severity: 'error',
  profiles: 'all',
  run: ({ chapters }) =>
    chapters
      .filter((c) => !c.cast.includes(c.pov))
      .map((c) => at('R05', c, `第 ${c.index} 章的 POV「${c.pov}」没有出现在 cast 里`, 'pov')),
};

/* ------------------------------ R06 ------------------------------ */

const R06: Rule = {
  id: 'R06',
  title: '第一章必须让主角与冲突同时在场',
  severity: 'error',
  profiles: ['webnovel'],
  run: ({ chapters, characters }) => {
    const first = chapters[0];
    if (!first) return [];
    const protagonist = characters?.find((c) => c.role === 'protagonist');
    if (!protagonist) return [];
    if (first.cast.includes(protagonist.name) || first.cast.includes(protagonist.id)) return [];
    return [at('R06', first, `第一章没有主角「${protagonist.name}」登场`, 'cast', '黄金第一章必须由主角推动')];
  },
};

/* ------------------------------ R07 ------------------------------ */

const R07: Rule = {
  id: 'R07',
  title: '前三章钩子强度 ≥ 4',
  severity: 'error',
  profiles: ['webnovel'],
  run: ({ chapters }) =>
    chapters
      .filter((c) => c.index <= 3)
      .filter((c) => (c.hookStrength ?? 0) < 4)
      .map((c) => at('R07', c, `第 ${c.index} 章钩子强度 ${c.hookStrength ?? '未填'}，前三章至少要 4`, 'hookStrength')),
};

/* ------------------------------ R08 ------------------------------ */

const R08: Rule = {
  id: 'R08',
  title: '不得连续两章钩子疲软',
  severity: 'warn',
  profiles: ['webnovel'],
  run: ({ chapters }) =>
    runs(chapters, (c) => (c.hookStrength ?? 0) <= 2, 2).map((start) => ({
      ruleId: 'R08',
      severity: 'warn' as const,
      message: `第 ${chapters[start]?.index}–${chapters[start + 1]?.index} 章连续两章钩子强度 ≤ 2`,
      ref: { kind: 'chapter' as const, index: chapters[start]?.index },
      field: 'hookStrength',
    })),
};

/* ------------------------------ R09 ------------------------------ */

const R09: Rule = {
  id: 'R09',
  title: '不得连续三章只是铺垫',
  severity: 'warn',
  profiles: ['webnovel'],
  run: ({ chapters }) =>
    runs(chapters, (c) => c.beatType === '铺垫', 3).map((start) => ({
      ruleId: 'R09',
      severity: 'warn' as const,
      message: `第 ${chapters[start]?.index}–${chapters[start + 2]?.index} 章连续三章都是铺垫`,
      ref: { kind: 'chapter' as const, index: chapters[start]?.index },
      field: 'beatType',
    })),
};

/* ------------------------------ R10 ------------------------------ */

const R10: Rule = {
  id: 'R10',
  title: '专名必须与术语表一致',
  severity: 'warn',
  profiles: 'all',
  run: ({ chapters, glossary }) => {
    if (!glossary?.length) return [];
    const known = new Set(glossary);
    return chapters.flatMap((c) =>
      c.cast
        .filter((name) => !known.has(name))
        .map((name) => at('R10', c, `第 ${c.index} 章的「${name}」未登记在术语表`, 'cast', undefined, 'warn')),
    );
  },
};

/* ------------------------------ R11 ------------------------------ */

const R11: Rule = {
  id: 'R11',
  title: '章节序号必须连续递增',
  severity: 'warn',
  profiles: 'all',
  run: ({ chapters }) => {
    const findings: RuleFinding[] = [];
    // 只检查相邻是否连续：局部上下文（例如生成第 3 章之后）不要求从 1 开始
    for (let i = 1; i < chapters.length; i += 1) {
      const prev = chapters[i - 1];
      const current = chapters[i];
      if (!prev || !current) continue;
      if (current.index !== prev.index + 1) {
        findings.push(
          at(
            'R11',
            current,
            `第 ${current.index} 章前是第 ${prev.index} 章，序号不连续`,
            'index',
            undefined,
            'warn',
          ),
        );
      }
    }
    return findings;
  },
};

/* ------------------------------ R12 ------------------------------ */

const R12: Rule = {
  id: 'R12',
  title: '主要角色必须在弧线节点登场',
  severity: 'warn',
  profiles: 'all',
  run: ({ chapters, arc, characters }) => {
    if (!arc || !chapters.length) return [];
    const total = chapters.length;
    const findings: RuleFinding[] = [];
    for (const ca of arc.characterArcs) {
      const name =
        characters?.find((c) => c.id === ca.characterId || c.name === ca.characterId)?.name ?? ca.characterId;
      for (const p of [0.25, 0.5, 0.75]) {
        const center = Math.max(1, Math.round(total * p));
        const window = chapters.filter((c) => Math.abs(c.index - center) <= 1);
        if (window.length && !window.some((c) => c.cast.includes(name) || c.cast.includes(ca.characterId))) {
          findings.push({
            ruleId: 'R12',
            severity: 'warn',
            message: `角色「${name}」在 ${Math.round(p * 100)}% 节点（约第 ${center} 章）没有登场`,
            ref: { kind: 'chapter', index: center },
            field: 'cast',
          });
        }
      }
    }
    return findings;
  },
};

/* ------------------------------ R13 ------------------------------ */

const R13: Rule = {
  id: 'R13',
  title: '相邻章疑似重复',
  severity: 'warn',
  profiles: 'all',
  run: ({ chapters, similarity, duplicateThreshold }) => {
    if (!similarity) return [];
    const threshold = duplicateThreshold ?? R13_DUPLICATE_THRESHOLD;
    const findings: RuleFinding[] = [];
    for (let i = 0; i < chapters.length - 1; i += 1) {
      const a = chapters[i];
      const b = chapters[i + 1];
      if (!a || !b) continue;
      const score = similarity(a.purpose, b.purpose);
      if (score > threshold) {
        findings.push({
          ruleId: 'R13',
          severity: 'warn',
          message: `第 ${a.index} 章与第 ${b.index} 章目的语义相似度 ${score.toFixed(2)}，疑似重复`,
          ref: { kind: 'chapter', index: b.index },
          field: 'purpose',
        });
      }
    }
    return findings;
  },
};

/* ------------------------------ R14 ------------------------------ */

const R14: Rule = {
  id: 'R14',
  title: '伏笔不能断供',
  severity: 'info',
  profiles: ['webnovel'],
  run: ({ chapters }) => {
    const findings: RuleFinding[] = [];
    for (let start = 0; start < chapters.length; start += 10) {
      const window = chapters.slice(start, start + 10);
      if (window.length < 10) break;
      const setups = window.reduce((sum, c) => sum + c.setup.length, 0);
      if (setups < 2) {
        findings.push({
          ruleId: 'R14',
          severity: 'info',
          message: `第 ${window[0]?.index}–${window[window.length - 1]?.index} 章只埋了 ${setups} 个伏笔`,
          ref: { kind: 'chapter', index: window[0]?.index },
          field: 'setup',
        });
      }
    }
    return findings;
  },
};

/* ------------------------------ R15 ------------------------------ */

const R15: Rule = {
  id: 'R15',
  title: '章节字数目标与总量偏差 ≤ 20%',
  severity: 'warn',
  profiles: 'all',
  run: ({ chapters, premise }) => {
    if (!chapters.length) return [];
    const sum = chapters.reduce((acc, c) => acc + c.targetWords, 0);
    const ratio = sum / premise.targetWords;
    if (ratio >= 0.8 && ratio <= 1.2) return [];
    return [
      {
        ruleId: 'R15',
        severity: 'warn',
        message: `章节字数合计 ${sum}，与目标 ${premise.targetWords} 相差 ${Math.round((ratio - 1) * 100)}%`,
        ref: { kind: 'premise' },
        field: 'targetWords',
      },
    ];
  },
};

export const RULES: Rule[] = [R01, R02, R03, R04, R05, R06, R07, R08, R09, R10, R11, R12, R13, R14, R15];

export function rulesFor(profile: RuleContext['profile']): Rule[] {
  return RULES.filter((rule) => rule.profiles === 'all' || rule.profiles.includes(profile));
}

/** 跑全部适用规则；章节先按 index 排序，规则内部不再排序 */
export function runRules(ctx: RuleContext): RuleFinding[] {
  const chapters = [...ctx.chapters].sort((a, b) => a.index - b.index);
  return rulesFor(ctx.profile).flatMap((rule) => rule.run({ ...ctx, chapters }));
}
