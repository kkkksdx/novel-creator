import type { Beat, Chapter, Premise } from '@/domain/schema';
import type { ReviewFindingDraft } from '@/domain/review';

export interface ExportBibleEntry {
  name: string;
  payload: Record<string, unknown>;
}

export interface ExportChapter {
  chapter: Chapter;
  beats: Beat[];
  manuscript: string;
  findings: Array<Pick<ReviewFindingDraft, 'category' | 'severity' | 'issue' | 'quote'>>;
}

export interface ExportInput {
  project: {
    title: string;
    profile: 'webnovel' | 'literary';
    genre: string;
    targetWords: number;
  };
  premise: Premise | null;
  characters: ExportBibleEntry[];
  world: ExportBibleEntry[];
  glossary: ExportBibleEntry[];
  style: ExportBibleEntry[];
  chapters: ExportChapter[];
}

const stringOf = (value: unknown): string => (typeof value === 'string' ? value : '');

function characterBlock(entry: ExportBibleEntry): string {
  const role = stringOf(entry.payload.role);
  const roleLabel = role === 'protagonist' ? '主角' : role === 'antagonist' ? '对手' : '配角';
  const lines = [`#### ${entry.name}（${roleLabel}）`];
  const fields: Array<[string, string]> = [
    ['外部欲望', stringOf(entry.payload.want)],
    ['内在需求', stringOf(entry.payload.need)],
    ['致命缺陷', stringOf(entry.payload.flaw)],
  ];
  for (const [label, value] of fields) {
    if (value) lines.push(`- ${label}：${value}`);
  }
  return lines.join('\n');
}

/** 导出为 Markdown：圣经 → 大纲 → 正文，一份文件带走整本书 */
export function toMarkdown(input: ExportInput): string {
  const { project, premise } = input;
  const out: string[] = [];

  out.push(`# ${project.title}`);
  out.push(
    `> ${project.profile === 'webnovel' ? '网文' : '文学向'}${project.genre ? ` · ${project.genre}` : ''} · 目标 ${project.targetWords.toLocaleString('zh-CN')} 字`,
  );

  if (premise) {
    out.push('', '## 种子');
    out.push(`- 一句话卖点：${premise.logline}`);
    out.push(`- 主题：${premise.theme}`);
    out.push(`- 反命题：${premise.antiTheme}`);
    out.push(
      `- 主角：想要「${premise.protagonist.want}」，需要「${premise.protagonist.need}」，缺陷「${premise.protagonist.flaw}」`,
    );
    out.push(
      `- 对手：想要「${premise.antagonist.want}」，压制手段「${premise.antagonist.power}」，此刻爆发因为「${premise.antagonist.whyNow}」`,
    );
    out.push(`- 结局方向：${premise.endingDirection}`);
    out.push(`- 基调：${premise.tone}`);
  }

  out.push('', '## 故事圣经');

  if (input.characters.length) {
    out.push('', '### 人物');
    for (const entry of input.characters) out.push('', characterBlock(entry));
  }

  const section = (title: string, entries: ExportBibleEntry[]) => {
    if (!entries.length) return;
    out.push('', `### ${title}`);
    for (const entry of entries) {
      out.push('', `#### ${entry.name}`);
      const detail = stringOf(entry.payload.detail);
      if (detail) out.push(detail);
    }
  };

  section('世界观', input.world);
  section('术语', input.glossary);
  section('文风', input.style);

  out.push('', '## 大纲与正文');

  if (input.chapters.length === 0) {
    out.push('', '（还没有章节）');
  }

  const sorted = [...input.chapters].sort((a, b) => a.chapter.index - b.chapter.index);

  for (const item of sorted) {
    const { chapter } = item;
    out.push('', `### 第 ${chapter.index} 章 ${chapter.title}`);

    const meta = [
      chapter.pov && `POV：${chapter.pov}`,
      chapter.time && `时间：${chapter.time}`,
      chapter.place && `地点：${chapter.place}`,
      chapter.cast.length && `登场：${chapter.cast.join('、')}`,
    ].filter(Boolean);
    if (meta.length) out.push(`- ${meta.join('　')}`);

    if (chapter.purpose) out.push(`- 目的：${chapter.purpose}`);
    if (chapter.conflict) out.push(`- 冲突：${chapter.conflict}`);
    if (chapter.cost) out.push(`- 代价：${chapter.cost}`);
    if (chapter.valueShift.from || chapter.valueShift.to) {
      out.push(`- 转折：从「${chapter.valueShift.from}」到「${chapter.valueShift.to}」`);
    }
    if (chapter.hook) {
      const strength = chapter.hookStrength ? `（强度 ${chapter.hookStrength}）` : '';
      out.push(`- 钩子${strength}：${chapter.hook}`);
    }

    if (item.beats.length) {
      out.push('', '**节拍**');
      item.beats.forEach((beat, index) => {
        out.push(
          `${index + 1}. [${beat.kind === 'scene' ? '场景' : '余波'}] ${beat.goal} → ${beat.outcome}｜新信息：${beat.infoGain}`,
        );
      });
    }

    if (item.findings.length) {
      out.push('', '**待处理意见**');
      for (const finding of item.findings) {
        out.push(
          `- [${finding.category}/${finding.severity}] ${finding.issue}${finding.quote ? `（原文：「${finding.quote}」）` : ''}`,
        );
      }
    }

    if (item.manuscript.trim()) {
      out.push('', item.manuscript.trim());
    }
  }

  return `${out.join('\n')}\n`;
}

/** 文件名去掉 Windows 非法字符 */
export function safeFileName(title: string): string {
  const cleaned = title.replace(/[\\/:*?"<>|]/g, '_').trim();
  return `${cleaned || '未命名'}.md`;
}
