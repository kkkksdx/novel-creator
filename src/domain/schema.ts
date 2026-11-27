import { z } from 'zod';

/**
 * 领域模型（《大纲模块设计》§3 的实现）。
 * 纯数据校验，零 IO、零网络 —— tests/ 可以直接跑（ARC-08）。
 */

export const PROFILE = {
  webnovel: 'webnovel',
  literary: 'literary',
} as const;

export const Profile = z.enum(['webnovel', 'literary']);
export type Profile = z.infer<typeof Profile>;

export const OutlineLevel = z.enum(['premise', 'arc', 'chapter', 'beat']);
export type OutlineLevel = z.infer<typeof OutlineLevel>;

export const ChapterStatus = z.enum(['draft', 'checked', 'locked']);
export type ChapterStatus = z.infer<typeof ChapterStatus>;

const nonEmpty = (label: string, max = 600) =>
  z
    .string()
    .trim()
    .min(1, `${label}不能为空`)
    .max(max, `${label}超过 ${max} 字`);

/* ------------------------------ 种子 ------------------------------ */

export const Protagonist = z.object({
  want: nonEmpty('外部欲望', 200),
  need: nonEmpty('内在需求', 200),
  flaw: nonEmpty('致命缺陷', 200),
  wound: z.string().trim().max(300).optional(),
});
export type Protagonist = z.infer<typeof Protagonist>;

export const Antagonist = z.object({
  want: nonEmpty('对手欲望', 200),
  power: nonEmpty('压制手段', 200),
  whyNow: nonEmpty('冲突为何此刻爆发', 300),
});
export type Antagonist = z.infer<typeof Antagonist>;

export const Premise = z.object({
  profile: Profile,
  genre: nonEmpty('类型', 40),
  logline: nonEmpty('一句话卖点', 120),
  theme: nonEmpty('主题命题', 200),
  antiTheme: nonEmpty('反命题', 200),
  protagonist: Protagonist,
  antagonist: Antagonist,
  endingDirection: nonEmpty('结局方向', 300),
  tone: nonEmpty('基调', 60),
  targetWords: z.number().int().min(1_000).max(5_000_000),
});
export type Premise = z.infer<typeof Premise>;

/* ------------------------------ 故事弧 ------------------------------ */

export const TurningPoints = z.object({
  inciting: nonEmpty('激励事件', 300),
  plotPoint1: nonEmpty('第一情节点', 300),
  midpoint: nonEmpty('中点', 300),
  allIsLost: nonEmpty('至暗时刻', 300),
  climax: nonEmpty('高潮', 300),
});
export type TurningPoints = z.infer<typeof TurningPoints>;

export const CharacterArc = z.object({
  characterId: z.string().min(1),
  at25: nonEmpty('25% 处状态', 200),
  at50: nonEmpty('50% 处状态', 200),
  at75: nonEmpty('75% 处状态', 200),
});
export type CharacterArc = z.infer<typeof CharacterArc>;

export const VolumeStake = z.object({
  volume: z.number().int().positive(),
  stakes: nonEmpty('卷级赌注', 300),
});
export type VolumeStake = z.infer<typeof VolumeStake>;

export const Arc = z.object({
  structure: z.enum(['three_act', 'four_part', 'qichengzhuanhe']),
  turningPoints: TurningPoints,
  characterArcs: z.array(CharacterArc).default([]),
  volumeStakes: z.array(VolumeStake).default([]),
});
export type Arc = z.infer<typeof Arc>;

/* ------------------------------ 章节 ------------------------------ */

export const ValueShift = z
  .object({
    from: nonEmpty('转折前', 200),
    to: nonEmpty('转折后', 200),
  })
  .refine((v) => v.from !== v.to, {
    message: '价值转折前后不能相同',
    path: ['to'],
  });
export type ValueShift = z.infer<typeof ValueShift>;

export const BeatType = z.enum(['爽点', '虐点', '铺垫', '转折']);
export type BeatType = z.infer<typeof BeatType>;

export const ChapterBase = z.object({
  index: z.number().int().positive(),
  title: nonEmpty('章节标题', 60),
  purpose: nonEmpty('章节目的', 400),
  conflict: nonEmpty('冲突', 300),
  cost: nonEmpty('代价', 300),
  valueShift: ValueShift,
  hook: nonEmpty('章末钩子', 300),
  // 仅网文档使用
  hookStrength: z.number().int().min(1).max(5).optional(),
  beatType: BeatType.optional(),
  pov: z.string().min(1, 'POV 不能为空'),
  time: nonEmpty('时间', 100),
  place: nonEmpty('地点', 100),
  cast: z.array(z.string().min(1)).min(1, '至少一个登场角色'),
  setup: z.array(z.string()).default([]),
  payoff: z.array(z.string()).default([]),
  targetWords: z.number().int().min(300).max(20_000),
  status: ChapterStatus.default('draft'),
});
export type Chapter = z.infer<typeof ChapterBase>;

/** 文学向不写爽点字段；网文允许缺省（由 R07/R08 提示，不阻断草稿） */
export function chapterSchemaFor(profile: Profile) {
  return ChapterBase.superRefine((chapter, ctx) => {
    if (profile !== 'literary') return;
    for (const key of ['hookStrength', 'beatType'] as const) {
      if (chapter[key] !== undefined) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: `文学向不使用 ${key}，请删除该字段`,
        });
      }
    }
  });
}

export const ChapterList = z.array(ChapterBase);
export type ChapterList = z.infer<typeof ChapterList>;

/* ------------------------------ 节拍 ------------------------------ */

export const Beat = z.object({
  chapterIndex: z.number().int().positive(),
  kind: z.enum(['scene', 'sequel']),
  goal: nonEmpty('目标', 200),
  conflict: nonEmpty('对抗', 200),
  outcome: nonEmpty('结果 / 决定', 200),
  infoGain: nonEmpty('信息增量', 200),
});
export type Beat = z.infer<typeof Beat>;

/* ------------------------------ 伏笔 ------------------------------ */

export const Foreshadow = z
  .object({
    id: z.string().min(1),
    name: nonEmpty('伏笔名称', 80),
    setupChapter: z.number().int().positive(),
    payoffChapter: z.number().int().positive().nullable(),
    status: z.enum(['open', 'paid', 'abandoned']),
    note: z.string().trim().max(300).default(''),
  })
  .refine((f) => f.payoffChapter === null || f.payoffChapter >= f.setupChapter, {
    message: '回收章不能早于埋设章',
    path: ['payoffChapter'],
  });
export type Foreshadow = z.infer<typeof Foreshadow>;

export const ForeshadowList = z.array(Foreshadow);
export type ForeshadowList = z.infer<typeof ForeshadowList>;

/* --------------------------- 按层级索引 --------------------------- */

/** 存库前的统一校验入口：level 决定用哪个 schema */
const payloadSchemas = {
  premise: Premise,
  arc: Arc,
  chapter: ChapterBase,
  beat: Beat,
} as const;

export function parseOutlinePayload(
  level: OutlineLevel,
  payload: unknown,
  profile?: Profile,
): { level: OutlineLevel; data: Premise | Arc | Chapter | Beat } {
  const schema = payloadSchemas[level];
  const parsed = schema.parse(payload);
  if (level === 'chapter' && profile) {
    chapterSchemaFor(profile).parse(parsed);
  }
  return { level, data: parsed as Premise | Arc | Chapter | Beat };
}
