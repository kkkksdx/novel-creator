import type { Chapter, Premise } from '@/domain/schema';
import { Premise as PremiseSchema } from '@/domain/schema';
import type { BibleCharacterView } from '@/domain/rules';
import type { BibleEntity, OutlineNode, Project } from '@/server/db/schema';

/** 草稿节点可能字段不全，规则不能因此崩掉 */
function str(raw: Record<string, unknown>, key: string): string {
  const value = raw[key];
  return typeof value === 'string' ? value : '';
}

function num(raw: Record<string, unknown>, key: string, fallback: number): number {
  const value = raw[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function list(raw: Record<string, unknown>, key: string): string[] {
  const value = raw[key];
  return Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : [];
}

export function toChapter(node: OutlineNode, fallbackIndex: number): Chapter {
  const raw = (node.payload ?? {}) as Record<string, unknown>;
  const shift = (raw.valueShift ?? {}) as Record<string, unknown>;
  const strength = raw.hookStrength;
  const beat = raw.beatType;

  return {
    index: num(raw, 'index', fallbackIndex),
    title: str(raw, 'title'),
    purpose: str(raw, 'purpose'),
    conflict: str(raw, 'conflict'),
    cost: str(raw, 'cost'),
    valueShift: { from: str(shift, 'from'), to: str(shift, 'to') },
    hook: str(raw, 'hook'),
    hookStrength: typeof strength === 'number' ? strength : undefined,
    beatType:
      beat === '爽点' || beat === '虐点' || beat === '铺垫' || beat === '转折' ? beat : undefined,
    pov: str(raw, 'pov'),
    time: str(raw, 'time'),
    place: str(raw, 'place'),
    cast: list(raw, 'cast'),
    setup: list(raw, 'setup'),
    payoff: list(raw, 'payoff'),
    targetWords: num(raw, 'targetWords', 3000),
    status: node.status === 'locked' ? 'locked' : node.status === 'checked' ? 'checked' : 'draft',
  };
}

/** 种子必须完整才能跑校验；缺失时返回 null，界面据此暂停校验 */
export function toPremise(node: OutlineNode | undefined, project: Project): Premise | null {
  if (!node) return null;
  const raw = (node.payload ?? {}) as Record<string, unknown>;

  const candidate = {
    profile: project.profile,
    genre: project.genre || '未定',
    logline: str(raw, 'logline'),
    theme: str(raw, 'theme'),
    antiTheme: str(raw, 'antiTheme'),
    protagonist: {
      want: str(raw, 'protagonistWant'),
      need: str(raw, 'protagonistNeed'),
      flaw: str(raw, 'protagonistFlaw'),
    },
    antagonist: {
      want: str(raw, 'antagonistWant'),
      power: str(raw, 'mainObstacle'),
      whyNow: str(raw, 'whyNow'),
    },
    endingDirection: str(raw, 'endingDirection'),
    tone: str(raw, 'tone'),
    targetWords: project.targetWords,
  };

  const result = PremiseSchema.safeParse(candidate);
  return result.success ? result.data : null;
}

export function toCharacters(entities: BibleEntity[]): BibleCharacterView[] {
  return entities.map((entity) => {
    const payload = (entity.payload ?? {}) as Record<string, unknown>;
    const role = payload.role;
    return {
      id: entity.id,
      name: entity.name,
      role: role === 'protagonist' || role === 'antagonist' ? role : 'supporting',
    };
  });
}
