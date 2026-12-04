import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_KEEP_DAYS,
  buildEntry,
  dayStamp,
  formatError,
  keepDays,
  logFilePath,
  minLevel,
  pruneOldLogs,
  redact,
  redactValue,
  writeLog,
} from '@/server/logging/logger';
import { listLogFiles, readRecentLogs } from '@/server/logging/reader';

let dir: string;

const envOf = (values: Record<string, string>): NodeJS.ProcessEnv =>
  values as unknown as NodeJS.ProcessEnv;

const env = envOf({ LOG_LEVEL: 'debug' });

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'novel-log-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('脱敏', () => {
  it('密钥字段的值一律打码', () => {
    const out = redact({
      apiKey: 'sk-real-key-value',
      authorization: 'Bearer abc',
      token: 't0ken',
      nested: { secret: 'x', cookie: 'y' },
    });
    expect(out.apiKey).toBe('***');
    expect(out.authorization).toBe('***');
    expect(out.token).toBe('***');
    expect((out.nested as Record<string, unknown>).secret).toBe('***');
    expect((out.nested as Record<string, unknown>).cookie).toBe('***');
  });

  it('正文类字段只记字数，不记内容（SEC-03）', () => {
    const text = '雨水砸在青石板上。陈默把书藏进地窖。';
    expect(redactValue('text', text)).toEqual({ chars: text.length });
    expect(redactValue('manuscript', text)).toEqual({ chars: text.length });
    expect(redactValue('quote', '一句原文')).toEqual({ chars: 4 });
  });

  it('普通字符串里混进来的密钥也会被打码', () => {
    const out = redactValue('note', '调用失败，key=sk-abcdef123456789 已失效');
    expect(String(out)).not.toContain('sk-abcdef123456789');
    expect(String(out)).toContain('***');
  });

  it('超长字符串截断，避免把半章塞进日志', () => {
    const out = String(redactValue('note', 'a'.repeat(500)));
    expect(out.length).toBeLessThan(260);
    expect(out).toContain('共 500 字');
  });

  it('Error 值转成 name/message/stack', () => {
    const shape = redactValue('err', new Error('炸了')) as Record<string, unknown>;
    expect(shape.name).toBe('Error');
    expect(shape.message).toBe('炸了');
  });

  it('数字与布尔原样保留', () => {
    expect(redact({ words: 2700, ok: true })).toEqual({ words: 2700, ok: true });
  });
});

describe('错误格式化', () => {
  it('Error 带堆栈，最多 8 行', () => {
    const shaped = formatError(new Error('boom'));
    expect(shaped.name).toBe('Error');
    expect(shaped.stack!.split('\n').length).toBeLessThanOrEqual(8);
  });

  it('非 Error 也能收成字符串', () => {
    expect(formatError('字符串错误').message).toBe('字符串错误');
    expect(formatError({ a: 1 }).message).toBe('{"a":1}');
  });
});

describe('文件名与配置', () => {
  it('按本地日期切分', () => {
    expect(dayStamp(new Date(2026, 11, 4, 23, 30))).toBe('2026-12-04');
    expect(logFilePath('/logs', new Date(2026, 0, 9))).toBe(join('/logs', 'app-2026-01-09.jsonl'));
  });

  it('默认级别 info，保留 14 天', () => {
    expect(minLevel(envOf({}))).toBe('info');
    expect(minLevel(envOf({ LOG_LEVEL: 'debug' }))).toBe('debug');
    expect(minLevel(envOf({ LOG_LEVEL: '乱写' }))).toBe('info');
    expect(keepDays(envOf({}))).toBe(DEFAULT_KEEP_DAYS);
    expect(keepDays(envOf({ LOG_KEEP_DAYS: '3' }))).toBe(3);
  });
});

describe('写日志', () => {
  it('一行一个 JSON，可直接解析', () => {
    writeLog('info', 'draft.done', { words: 2700 }, { dir, env, silent: true });
    writeLog('error', 'draft.failed', { words: 0, err: new Error('空回复') }, { dir, env, silent: true });

    const lines = readFileSync(logFilePath(dir, new Date()), 'utf8').trim().split('\n');
    expect(lines).toHaveLength(2);

    const first = JSON.parse(lines[0]!);
    expect(first.event).toBe('draft.done');
    expect(first.level).toBe('info');
    expect(first.words).toBe(2700);

    const second = JSON.parse(lines[1]!);
    expect(second.err.message).toBe('空回复');
  });

  it('低于阈值的级别不写', () => {
    writeLog('debug', 'noise', {}, { dir, env: envOf({ LOG_LEVEL: 'warn' }), silent: true });
    expect(readRecentLogs({ dir })).toEqual([]);
  });

  it('正文不会落盘', () => {
    writeLog('info', 'draft.done', { text: '这是一整章正文，绝不该出现在日志里' }, { dir, env, silent: true });
    const raw = readFileSync(logFilePath(dir, new Date()), 'utf8');
    expect(raw).not.toContain('绝不该出现在日志里');
    expect(raw).toContain('chars');
  });

  it('写不进去也不抛错（业务不受影响）', () => {
    const badDir = join(dir, 'nested', '\u0000invalid');
    expect(() => writeLog('error', 'boom', {}, { dir: badDir, env, silent: true })).not.toThrow();
  });

  it('清理超过保留天数的文件', () => {
    const now = new Date(2026, 11, 4);
    writeFileSync(join(dir, 'app-2026-11-01.jsonl'), '{}\n');
    writeFileSync(join(dir, 'app-2026-12-03.jsonl'), '{}\n');

    const removed = pruneOldLogs(dir, now, 14);
    expect(removed).toEqual(['app-2026-11-01.jsonl']);
    expect(readdirSync(dir).sort()).toEqual(['app-2026-12-03.jsonl']);
  });
});

describe('读日志', () => {
  it('新的在前，并按级别筛选', () => {
    writeLog('info', 'a', {}, { dir, env, silent: true });
    writeLog('error', 'b', {}, { dir, env, silent: true });
    writeLog('warn', 'c', {}, { dir, env, silent: true });

    expect(readRecentLogs({ dir }).map((entry) => entry.event)).toEqual(['c', 'b', 'a']);
    expect(readRecentLogs({ dir, level: 'error' }).map((entry) => entry.event)).toEqual(['b']);
  });

  it('limit 生效', () => {
    for (let i = 0; i < 10; i += 1) writeLog('info', `e${i}`, {}, { dir, env, silent: true });
    expect(readRecentLogs({ dir, limit: 3 }).map((entry) => entry.event)).toEqual(['e9', 'e8', 'e7']);
  });

  it('坏行跳过，不影响其它记录', () => {
    const file = logFilePath(dir, new Date());
    writeFileSync(
      file,
      `${JSON.stringify(buildEntry('info', 'good'))}\n这不是 JSON\n{"t":"x"}\n`,
    );
    const entries = readRecentLogs({ dir });
    expect(entries.map((entry) => entry.event)).toEqual(['good']);
  });

  it('目录不存在时返回空，不抛错', () => {
    expect(listLogFiles(join(dir, 'missing'))).toEqual([]);
    expect(readRecentLogs({ dir: join(dir, 'missing') })).toEqual([]);
  });
});
