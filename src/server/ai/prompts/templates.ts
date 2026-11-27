import type { ChatMessage } from '../transport';
import { render } from './render';

export interface ProjectBrief {
  profile: 'webnovel' | 'literary';
  genre: string;
  logline: string;
  theme: string;
  antiTheme: string;
  protagonistWant: string;
  protagonistNeed: string;
  protagonistFlaw: string;
  antagonistWant: string;
  antagonistPower: string;
}

const profileRule = (profile: string): string =>
  profile === 'webnovel'
    ? '钩子必须留悬念，hookStrength 自评 1-5；前三章 hookStrength 不低于 4。'
    : '本档不用 hookStrength / beatType 字段，重点在语言质感与信息密度。';

/* ------------------------------ 种子 ------------------------------ */

export interface PremiseInput extends ProjectBrief {
  seed: string;
}

export function premisePrompt(input: PremiseInput): ChatMessage[] {
  const system = render(`你是【故事策划】。只输出一个 JSON 对象，不要解释，不要 Markdown 代码块。`, {});

  const user = render(
    `【作者的一句话想法】
{{seed}}

【项目设定】
题材档位：{{profile}}　类型：{{genre}}
已定的主题：{{theme}}　反命题：{{antiTheme}}

【任务】
给出 3 个不同的种子方案（Premise），每个都要能撑起一部长篇。
三者的主角处境必须明显不同，不要只是换名字。

【硬性要求】
1. theme 必须是陈述句命题，不接受“关于成长”这类短语。
2. antiTheme 要真的能和 theme 对抗，不是它的反面口号。
3. protagonist.flaw 必须是会导致失败的具体缺陷，不是“太善良”。
4. antagonist.whyNow 要回答“为什么冲突是现在爆发，而不是去年”。
5. 输出 JSON 对象：{ "items": [ ... ] }，items 是长度 3 的数组，每项字段：logline / theme /
   antiTheme / protagonist{want,need,flaw} / antagonist{want,power,whyNow} / endingDirection / tone。

【自检】输出前逐条核对以上 5 条。`,
    {
      seed: input.seed,
      profile: input.profile === 'webnovel' ? '网文' : '文学向',
      genre: input.genre,
      theme: input.theme || '（未定，由你提出）',
      antiTheme: input.antiTheme || '（未定，由你提出）',
    },
  );

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

/* ------------------------------ 故事弧 ------------------------------ */

export interface ArcInput extends ProjectBrief {
  endingDirection: string;
  protagonistFlaw: string;
}

export function arcPrompt(input: ArcInput): ChatMessage[] {
  const system = '你是【故事架构师】。只输出 JSON，不要解释，不要 Markdown 代码块。';

  const user = render(
    `【项目】
卖点：{{logline}}
主题：{{theme}} ／ 反命题：{{antiTheme}}
主角：want={{protagonistWant}} need={{protagonistNeed}} flaw={{protagonistFlaw}}
对手：want={{antagonistWant}} 压制方式={{antagonistPower}}
既定结局方向：{{endingDirection}}

【任务】
给出一个三幕故事弧。转折点要落在具体事件上，不要写“主角陷入危机”这种抽象描述。

【硬性要求】
1. 五个转折点：inciting / plotPoint1 / midpoint / allIsLost / climax，各一句话，写“发生了什么”。
2. 每个转折都要改变主角的处境或认知，不能只是加剧原有困境。
3. climax 必须同时回应 theme 与 antiTheme。
4. 输出字段：structure（固定 "three_act"）/ turningPoints{五个字段} / characterArcs[] / volumeStakes[]。`,
    {
      logline: input.logline,
      theme: input.theme,
      antiTheme: input.antiTheme,
      protagonistWant: input.protagonistWant,
      protagonistNeed: input.protagonistNeed,
      protagonistFlaw: input.protagonistFlaw,
      antagonistWant: input.antagonistWant,
      antagonistPower: input.antagonistPower,
      endingDirection: input.endingDirection,
    },
  );

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

/* ------------------------------ 章节 ------------------------------ */

export interface ChapterInput extends ProjectBrief {
  arcTurningPoints: string;
  recentChapters: string;
  volumeSummary: string;
  openForeshadows: string;
  index: number;
  arcStage: string;
}

export function chapterPrompt(input: ChapterInput): ChatMessage[] {
  const system = '你是【章节大纲师】。只输出 JSON，不要解释，不要 Markdown 代码块。';

  const user = render(
    `【项目】
题材档位：{{profile}}　类型：{{genre}}
卖点：{{logline}}
主题：{{theme}} ／ 反命题：{{antiTheme}}
主角：want={{protagonistWant}} need={{protagonistNeed}} flaw={{protagonistFlaw}}
对手：want={{antagonistWant}} 压制方式={{antagonistPower}}

【已有结构】
故事弧转折：{{arcTurningPoints}}
最近 5 章：{{recentChapters}}
更早章节摘要：{{volumeSummary}}
未回收伏笔：{{openForeshadows}}

【任务】
写第 {{index}} 章大纲。它必须把故事推到：{{arcStage}}

【硬性要求】
1. purpose 写“发生了什么”，禁止形容词式总结。
2. valueShift 的 from 与 to 必须是处境/认知/关系的实质变化。
3. {{profileRule}}
4. 埋设的伏笔必须进 setup[]，并给出计划回收章。
5. 不得引入圣经里没有的人物或专名。

【自检】输出前逐条核对以上 5 条，不合规先自行修正。`,
    {
      profile: input.profile === 'webnovel' ? '网文' : '文学向',
      genre: input.genre,
      logline: input.logline,
      theme: input.theme,
      antiTheme: input.antiTheme,
      protagonistWant: input.protagonistWant,
      protagonistNeed: input.protagonistNeed,
      protagonistFlaw: input.protagonistFlaw,
      antagonistWant: input.antagonistWant,
      antagonistPower: input.antagonistPower,
      arcTurningPoints: input.arcTurningPoints,
      recentChapters: input.recentChapters || '（尚无）',
      volumeSummary: input.volumeSummary || '（尚无）',
      openForeshadows: input.openForeshadows || '（无）',
      index: input.index,
      arcStage: input.arcStage,
      profileRule: profileRule(input.profile),
    },
  );

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

/* ------------------------------ 节拍 ------------------------------ */

export interface BeatInput {
  chapterIndex: number;
  chapterTitle: string;
  purpose: string;
  conflict: string;
  cost: string;
  valueShiftFrom: string;
  valueShiftTo: string;
}

export function beatPrompt(input: BeatInput): ChatMessage[] {
  const system = '你是【场景节拍师】。只输出 JSON 对象，不要解释，不要 Markdown 代码块。';

  const user = render(
    `【本章】
第 {{chapterIndex}} 章《{{chapterTitle}}》
目的：{{purpose}}
冲突：{{conflict}}　代价：{{cost}}
价值转折：从「{{valueShiftFrom}}」到「{{valueShiftTo}}」

【任务】
把这一章拆成 2-5 个节拍。

【硬性要求】
1. kind 只能是 scene（目标—冲突—挫折）或 sequel（反应—困境—决定），两者要交替，不要全是同一种。
2. goal / conflict / outcome 各写一句话，必须具体，禁止“内心挣扎”这类空转。
3. 每个节拍都要有 infoGain：读者在这一点获得了什么新信息。
4. 最后一个节拍必须落到本章的价值转折上。
5. 输出 JSON 对象：{ "items": [ ... ] }，items 里每项字段：kind / goal / conflict / outcome / infoGain。`,
    {
      chapterIndex: input.chapterIndex,
      chapterTitle: input.chapterTitle,
      purpose: input.purpose,
      conflict: input.conflict,
      cost: input.cost,
      valueShiftFrom: input.valueShiftFrom,
      valueShiftTo: input.valueShiftTo,
    },
  );

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

/* ------------------------------ 正文草稿 ------------------------------ */

export interface DraftInput {
  chapterIndex: number;
  chapterTitle: string;
  purpose: string;
  conflict: string;
  cost: string;
  pov: string;
  time: string;
  place: string;
  cast: string;
  beats: string;
  styleSample: string;
  previousTail: string;
}

export function draftPrompt(input: DraftInput): ChatMessage[] {
  const system = '你是【执笔】。直接写正文，不要标题、不要解释、不要 Markdown 标记。';

  const user = render(
    `【本章】
第 {{chapterIndex}} 章《{{chapterTitle}}》
目的：{{purpose}}
冲突：{{conflict}}　代价：{{cost}}
POV：{{pov}}　时间：{{time}}　地点：{{place}}
登场：{{cast}}

【节拍】
{{beats}}

【上一章结尾】
{{previousTail}}

【文风样张】
{{styleSample}}

【要求】
1. 按节拍顺序推进，不要跳过任何一节，也不要在节拍之间加解释性旁白。
2. 只写这一章，不要提前写下一章的内容，不要在结尾做总结。
3. 对话要带动作，不要连续三句以上的纯对白。
4. 收在本章的价值转折上，最后一句留悬念。
5. 语言贴近文风样张，不要用“仿佛”“似乎”这类模糊词堆气氛。`,
    {
      chapterIndex: input.chapterIndex,
      chapterTitle: input.chapterTitle,
      purpose: input.purpose,
      conflict: input.conflict,
      cost: input.cost,
      pov: input.pov,
      time: input.time,
      place: input.place,
      cast: input.cast,
      beats: input.beats || '（尚无节拍，按本章目的自行安排）',
      previousTail: input.previousTail || '（这是第一章）',
      styleSample: input.styleSample || '（尚未设置文风样张，保持克制、具体、少形容词）',
    },
  );

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

/* ------------------------------ 审校 ------------------------------ */

export interface CriticInput {
  chapterIndex: number;
  draftText: string;
  styleSample: string;
}

export function criticPrompt(input: CriticInput): ChatMessage[] {
  const system = '你是【编辑】。只输出 JSON 对象，不要解释，不要 Markdown 代码块。';

  const user = render(
    `【正文】第 {{chapterIndex}} 章
{{draftText}}

【文风样张】
{{styleSample}}

【任务】
以编辑身份审这一章，指出真问题。

【硬性要求】
1. 最多 8 条；没有问题就输出空数组 []。宁缺毋滥。
2. 每条必须引用原文片段 quote，**逐字摘录，不要改写、不要概括**。
3. category 只能是：节奏 / 逻辑 / 文风 / 毒点 / 连续性。
4. issue 说清“哪里不对”，suggestion 说清“怎么改”，都要具体。
5. 不要提“可以更精彩”“建议加强冲突”这类空话。
6. 输出 JSON 对象：{ "items": [ ... ] }，items 里每项字段：category / severity / quote / issue /
   suggestion。severity 取 error（必须改）/ warn（该改）/ info（可选）。`,
    {
      chapterIndex: input.chapterIndex,
      draftText: input.draftText,
      styleSample: input.styleSample || '（未设置文风样张）',
    },
  );

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

/* ------------------------------ 状态回写 ------------------------------ */

export interface StateInput {
  chapterIndex: number;
  draftText: string;
  knownCharacters: string;
}

export function statePrompt(input: StateInput): ChatMessage[] {
  const system = '你是【连续性管家】。只输出 JSON 对象，不要解释，不要 Markdown 代码块。';

  const user = render(
    `【正文】第 {{chapterIndex}} 章
{{draftText}}

【已登记角色】
{{knownCharacters}}

【任务】
抽取这一章结束时的世界状态，供后续章节保持一致。

【硬性要求】
1. 只记录正文里真的发生的变化，不推测、不补全。
2. entries 覆盖本章出场的每个角色；character 必须使用已登记的名字，一个字都不能改。
3. knows 写具体信息（如“巡逻队三天后会再来”），不要写“知道了真相”。
4. holds 写具体物件，不要写“一些东西”。
5. relations 只写发生实质变化的关系。
6. worldFacts 写本章新确立的世界规则；openThreads 写悬而未决的线。
7. 输出字段：chapterIndex / entries[{character,location,condition,knows,holds,relations[{with,change}]}] /
   worldFacts[] / openThreads[]。`,
    {
      chapterIndex: input.chapterIndex,
      draftText: input.draftText,
      knownCharacters: input.knownCharacters || '（尚未登记角色）',
    },
  );

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

/* ------------------------------ 修复 ------------------------------ */

export interface RepairInput {
  failedRules: string[];
  whitelistFields: string[];
  previous: string;
}

export function repairPrompt(input: RepairInput): ChatMessage[] {
  const system = '你只输出 JSON，不要解释。';

  const user = render(
    `你上次输出违反了这些规则：{{failedRules}}

只修改这些字段：{{whitelistFields}}
其余字段必须原样返回，一个字符都不要动。

上次输出：
{{previous}}

仍然只输出 JSON。`,
    {
      failedRules: input.failedRules.join('；'),
      whitelistFields: input.whitelistFields.join('、'),
      previous: input.previous,
    },
  );

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}
