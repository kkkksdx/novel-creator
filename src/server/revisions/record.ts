import type { AppDb } from '@/server/db/client';
import type { Revision } from '@/server/db/schema';
import { appendRevision } from '@/server/db/repositories/revisions';
import { countWords } from '@/lib/manuscript';

export type Snapshot = Record<string, unknown>;

export interface ChangeRecord {
  projectId: string;
  entityType: string;
  entityId: string;
  source: 'human' | 'agent' | 'system';
  before: Snapshot | null;
  after: Snapshot | null;
  note?: string;
}

/**
 * 统一写入变更：保存前后快照，回滚才有依据。
 * 只有 {created: x} 这种旧格式的记录不支持回滚，界面会标出来。
 */
export function recordChange(db: AppDb, change: ChangeRecord): Revision {
  return appendRevision(db, {
    projectId: change.projectId,
    entityType: change.entityType,
    entityId: change.entityId,
    source: change.source,
    diff: {
      before: change.before,
      after: change.after,
      note: change.note ?? '',
    },
  });
}

export interface SnapshotPair {
  before: Snapshot | null;
  after: Snapshot | null;
}

export function readSnapshot(revision: Revision): SnapshotPair | null {
  const diff = revision.diff as Record<string, unknown> | null;
  if (!diff || typeof diff !== 'object' || !('before' in diff) || !('after' in diff)) return null;
  return {
    before: (diff.before as Snapshot | null) ?? null,
    after: (diff.after as Snapshot | null) ?? null,
  };
}

export interface DiffEntry {
  key: string;
  from: string;
  to: string;
}

const CLIP = 60;

/** 差异表只给一眼能看懂的量，正文动辄几千字，原样铺进去会撑爆表格 */
function clip(value: string): string {
  return value.length > CLIP ? `${value.slice(0, CLIP)}…（共 ${value.length} 字）` : value;
}

function isManuscript(value: object): value is { text: string } {
  return typeof (value as { text?: unknown }).text === 'string';
}

/** 粗粒度字段对比：把对象拍平成字符串，够界面展示用 */
export function diffEntries(before: Snapshot | null, after: Snapshot | null): DiffEntry[] {
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  const render = (value: unknown): string => {
    if (value === undefined || value === null) return '—';
    if (typeof value === 'string') return value ? clip(value) : '（空）';
    if (Array.isArray(value)) return value.length ? value.join('、') : '（无）';
    if (typeof value === 'object') {
      if (isManuscript(value)) return `正文 ${countWords(value.text)} 字：${clip(value.text)}`;
      return clip(JSON.stringify(value));
    }
    return String(value);
  };

  return [...keys]
    .map((key) => ({
      key,
      from: render(before?.[key]),
      to: render(after?.[key]),
    }))
    .filter((entry) => entry.from !== entry.to);
}
