import { appendFileSync, existsSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

/**
 * 运行日志：一行一个 JSON 追加到 `data/logs/app-YYYY-MM-DD.jsonl`。
 *
 * 三条硬规则：
 * 1. 不落正文（`SEC-03`）——`text/content/manuscript/quote` 这类字段只记字数；
 * 2. 不落密钥——key 名敏感或值形如 `sk-xxx` 一律打码；
 * 3. 日志写失败不能影响业务——调用方永远拿到正常返回，写日志自己兜住异常。
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export const LOG_LEVELS: readonly LogLevel[] = ['debug', 'info', 'warn', 'error'];

const LEVEL_WEIGHT: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

export const DEFAULT_LOG_DIR = './data/logs';
export const DEFAULT_KEEP_DAYS = 14;

/** 敏感字段名：值一律打码 */
const SECRET_KEY = /(api[-_]?key|authorization|auth|cookie|token|secret|password|passwd)/i;

/** 正文字段名：只留长度，绝不落内容 */
const BODY_KEY = /^(text|content|manuscript|quote|body|prompt|rawtext|draft|excerpt)$/i;

/** 值里混进来的密钥样式：兜底打码 */
const SECRET_VALUE = /\b(?:sk|ghp|gho|github_pat|pat)[-_][A-Za-z0-9_]{8,}/g;

export interface LogEntry {
  t: string;
  level: LogLevel;
  event: string;
  [key: string]: unknown;
}

export interface LogFields {
  [key: string]: unknown;
}

export function isLogLevel(value: unknown): value is LogLevel {
  return typeof value === 'string' && (LOG_LEVELS as readonly string[]).includes(value);
}

/** 当前允许的最低级别，默认 info；可用 LOG_LEVEL 调 */
export function minLevel(env: NodeJS.ProcessEnv = process.env): LogLevel {
  const raw = env.LOG_LEVEL;
  return isLogLevel(raw) ? raw : 'info';
}

export function resolveLogDir(env: NodeJS.ProcessEnv = process.env): string {
  return env.LOG_DIR || DEFAULT_LOG_DIR;
}

export function keepDays(env: NodeJS.ProcessEnv = process.env): number {
  const raw = Number(env.LOG_KEEP_DAYS);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_KEEP_DAYS;
}

/** 本地日期（不是 UTC），文件名跟作者看到的时间一致 */
export function dayStamp(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function logFilePath(dir: string, date: Date): string {
  return join(dir, `app-${dayStamp(date)}.jsonl`);
}

/** 把任意值收成能安全写进日志的形状 */
export function redactValue(key: string, value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;

  if (SECRET_KEY.test(key)) return '***';

  if (typeof value === 'string') {
    if (BODY_KEY.test(key)) return { chars: value.length };
    if (SECRET_VALUE.test(value)) {
      SECRET_VALUE.lastIndex = 0;
      return value.replace(SECRET_VALUE, '***');
    }
    SECRET_VALUE.lastIndex = 0;
    // 单值过长一律截断，避免把半章正文写进日志
    return value.length > 200 ? `${value.slice(0, 200)}…（共 ${value.length} 字）` : value;
  }

  if (typeof value === 'number' || typeof value === 'boolean') return value;

  if (value instanceof Error) return formatError(value);

  if (Array.isArray(value)) {
    if (depth > 3) return `[数组 ${value.length} 项]`;
    return value.slice(0, 20).map((item, index) => redactValue(`${key}[${index}]`, item, depth + 1));
  }

  if (typeof value === 'object') {
    if (depth > 3) return '[嵌套过深]';
    const out: Record<string, unknown> = {};
    for (const [childKey, childValue] of Object.entries(value as Record<string, unknown>)) {
      out[childKey] = redactValue(childKey, childValue, depth + 1);
    }
    return out;
  }

  return String(value);
}

export function redact(fields: LogFields): LogFields {
  const out: LogFields = {};
  for (const [key, value] of Object.entries(fields)) {
    out[key] = redactValue(key, value);
  }
  return out;
}

export interface ErrorShape {
  name: string;
  message: string;
  stack?: string;
}

export function formatError(error: unknown): ErrorShape {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack?.split('\n').slice(0, 8).join('\n'),
    };
  }
  if (typeof error === 'string') return { name: 'Error', message: error };
  try {
    return { name: 'Unknown', message: JSON.stringify(error) };
  } catch {
    return { name: 'Unknown', message: String(error) };
  }
}

/** 组装一条日志（纯函数，便于单测；时间与落盘在外面做） */
export function buildEntry(
  level: LogLevel,
  event: string,
  fields: LogFields = {},
  now: Date = new Date(),
): LogEntry {
  return { t: now.toISOString(), level, event, ...redact(fields) };
}

let prunedOn: string | null = null;

/** 删掉超过保留天数的日志文件；同一天只扫一次 */
export function pruneOldLogs(dir: string, now: Date, days: number): string[] {
  if (!existsSync(dir)) return [];

  const removed: string[] = [];
  const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  const cutoffStamp = dayStamp(cutoff);

  for (const name of readdirSync(dir)) {
    const match = /^app-(\d{4}-\d{2}-\d{2})\.jsonl$/.exec(name);
    if (!match) continue;
    if (match[1]! < cutoffStamp) {
      try {
        unlinkSync(join(dir, name));
        removed.push(name);
      } catch {
        // 删不掉就算了，日志清理不该影响任何东西
      }
    }
  }

  return removed;
}

export interface WriteOptions {
  dir?: string;
  now?: Date;
  env?: NodeJS.ProcessEnv;
  /** 测试用：关掉控制台输出 */
  silent?: boolean;
}

/** 真正落盘。任何异常都吞在这里，绝不向上抛（否则日志会拖垮业务） */
export function writeLog(
  level: LogLevel,
  event: string,
  fields: LogFields = {},
  options: WriteOptions = {},
): LogEntry | null {
  const env = options.env ?? process.env;
  if (env.LOG_ENABLED === 'false') return null;
  if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[minLevel(env)]) return null;

  const now = options.now ?? new Date();
  const dir = options.dir ?? resolveLogDir(env);
  const entry = buildEntry(level, event, fields, now);

  if (!options.silent) {
    const line = `[${entry.t}] ${level.toUpperCase()} ${event}`;
    if (level === 'error') console.error(line, entry.err ?? '');
    else if (level === 'warn') console.warn(line, entry.err ?? '');
    else console.log(line);
  }

  try {
    mkdirSync(dir, { recursive: true });
    appendFileSync(logFilePath(dir, now), `${JSON.stringify(entry)}\n`, 'utf8');

    const stamp = dayStamp(now);
    if (prunedOn !== stamp) {
      prunedOn = stamp;
      pruneOldLogs(dir, now, keepDays(env));
    }
  } catch {
    // 磁盘满、权限不足都会走到这儿：宁可丢日志，也不能让业务流程失败
    if (!options.silent) console.warn('[log] 写入失败，已忽略');
  }

  return entry;
}

/** 出错时的统一入口：自动带上 name/message/stack */
export function logError(event: string, error: unknown, fields: LogFields = {}): LogEntry | null {
  return writeLog('error', event, { ...fields, err: formatError(error) });
}

export const logger = {
  debug: (event: string, fields?: LogFields) => writeLog('debug', event, fields),
  info: (event: string, fields?: LogFields) => writeLog('info', event, fields),
  warn: (event: string, fields?: LogFields) => writeLog('warn', event, fields),
  error: logError,
};
