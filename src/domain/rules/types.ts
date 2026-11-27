import type { Arc, Beat, Chapter, Foreshadow, Premise, Profile } from '../schema';

export type Severity = 'error' | 'warn' | 'info';

export interface BibleCharacterView {
  id: string;
  name: string;
  role?: 'protagonist' | 'antagonist' | 'supporting';
}

export interface FindingRef {
  kind: 'premise' | 'arc' | 'chapter' | 'foreshadow';
  index?: number;
  id?: string;
}

export interface RuleFinding {
  ruleId: string;
  severity: Severity;
  message: string;
  ref?: FindingRef;
  /** 出问题的字段路径，供“一键修”构造白名单 */
  field?: string;
  fixHint?: string;
}

/**
 * 规则上下文。chapters 已按 index 升序传入。
 * 数据缺失时规则必须“跳过”而不是误报——草稿阶段允许信息不全。
 */
export interface RuleContext {
  profile: Profile;
  premise: Premise;
  arc?: Arc;
  chapters: Chapter[];
  beats?: Beat[];
  foreshadows: Foreshadow[];
  characters?: BibleCharacterView[];
  glossary?: string[];
  /** 注入的相似度函数（T3.4 接本地 embedding）；缺失时 R13 跳过 */
  similarity?: (a: string, b: string) => number;
  /** R13 判重阈值；不传用 thresholds.ts 里的实测值 */
  duplicateThreshold?: number;
}

export interface Rule {
  id: string;
  title: string;
  severity: Severity;
  /** 'all' 表示两档都跑 */
  profiles: Profile[] | 'all';
  run(ctx: RuleContext): RuleFinding[];
}
