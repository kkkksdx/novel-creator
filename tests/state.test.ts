import { beforeEach, describe, expect, it } from 'vitest';
import type { AppDb } from '@/server/db/client';
import { createTestDb } from './helpers/db';
import { createProject } from '@/server/db/repositories/projects';
import { createOutlineNode } from '@/server/db/repositories/outline';
import { getLedger, readLedger, replaceLedger } from '@/server/db/repositories/state-ledgers';
import { ledgerIssues, summarizeLedger, type StateLedgerDraft } from '@/domain/state';
import type { Completer } from '@/server/ai/orchestrate';
import type { CompletionResult } from '@/server/ai/gateway';
import { generateLedger } from '@/server/ai/roles/continuity';

let db: AppDb;

beforeEach(() => {
  db = createTestDb();
});

const ledger: StateLedgerDraft = {
  chapterIndex: 1,
  entries: [
    {
      character: '陈默',
      location: '旧书店',
      condition: '手上有伤',
      knows: ['巡逻队三天后会再来'],
      holds: ['一箱旧书', '三张配给券'],
      relations: [{ with: '老周', change: '从邻居变成债主' }],
    },
  ],
  worldFacts: ['配额令真实有效'],
  openThreads: ['账册的来源'],
};

const reply = (content: string): CompletionResult => ({
  content,
  model: 'fake',
  tokensIn: 1,
  tokensOut: 1,
  costMicros: 1,
  durationMs: 1,
});

const scripted = (...contents: string[]): Completer => {
  let index = 0;
  return async () => reply(contents[Math.min(index++, contents.length - 1)]!);
};

describe('状态冲突检测', () => {
  it('角色都在圣经里就不报问题', () => {
    expect(ledgerIssues(ledger, ['陈默', '老周'])).toHaveLength(0);
  });

  it('未登记角色被挑出', () => {
    const issues = ledgerIssues(ledger, ['老周']);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.ruleId).toBe('STATE-01');
    expect(issues[0]?.message).toContain('陈默');
  });

  it('没有登记任何角色时跳过，不误报', () => {
    expect(ledgerIssues(ledger, [])).toHaveLength(0);
  });

  it('摘要能压缩成一行', () => {
    expect(summarizeLedger(ledger)).toContain('陈默@旧书店');
    expect(summarizeLedger(ledger)).toContain('知1');
  });
});

describe('状态存储', () => {
  it('写入后可读回，替换时旧的软删', () => {
    const project = createProject(db, { title: 'T' });
    const node = createOutlineNode(db, { projectId: project.id, level: 'chapter', payload: { index: 1 } });

    replaceLedger(db, project.id, node.id, ledger);
    const first = readLedger(getLedger(db, node.id));
    expect(first?.entries[0]?.character).toBe('陈默');

    replaceLedger(db, project.id, node.id, {
      ...ledger,
      entries: [{ ...ledger.entries[0]!, location: '地窖' }],
    });
    const second = readLedger(getLedger(db, node.id));
    expect(second?.entries[0]?.location).toBe('地窖');
  });
});

describe('状态生成', () => {
  it('合法输出通过', async () => {
    const result = await generateLedger(scripted(JSON.stringify(ledger)), {
      chapterIndex: 1,
      draftText: '正文内容',
      knownCharacters: ['陈默', '老周'],
    });
    expect(result.status).toBe('ok');
  });

  it('章号不符会被挑出', async () => {
    const result = await generateLedger(scripted(JSON.stringify({ ...ledger, chapterIndex: 9 })), {
      chapterIndex: 1,
      draftText: '正文',
      knownCharacters: ['陈默'],
    });
    expect(result.status).toBe('needs_human');
    expect(result.issues.some((i) => i.ruleId === 'STATE-02')).toBe(true);
  });

  it('出现圣经外角色会被挑出', async () => {
    const result = await generateLedger(scripted(JSON.stringify(ledger)), {
      chapterIndex: 1,
      draftText: '正文',
      knownCharacters: ['老周'],
    });
    expect(result.status).toBe('needs_human');
  });
});
