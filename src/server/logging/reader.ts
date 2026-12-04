import { closeSync, existsSync, openSync, readdirSync, readSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { isLogLevel, resolveLogDir, type LogEntry, type LogLevel } from './logger';

export interface LogFileInfo {
  name: string;
  date: string;
  bytes: number;
}

const FILE_PATTERN = /^app-(\d{4}-\d{2}-\d{2})\.jsonl$/;

/** 文件列表，新的在前 */
export function listLogFiles(dir: string = resolveLogDir()): LogFileInfo[] {
  if (!existsSync(dir)) return [];

  return readdirSync(dir)
    .flatMap((name) => {
      const match = FILE_PATTERN.exec(name);
      if (!match) return [];
      try {
        return [{ name, date: match[1]!, bytes: statSync(join(dir, name)).size }];
      } catch {
        return [];
      }
    })
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

/** 只读文件尾部，避免一天写了几十兆时把整份读进内存 */
function readTail(filePath: string, maxBytes: number): string {
  const { size } = statSync(filePath);
  const length = Math.min(size, maxBytes);
  const start = size - length;

  const buffer = Buffer.alloc(length);
  const fd = openSync(filePath, 'r');
  try {
    readSync(fd, buffer, 0, length, start);
  } finally {
    closeSync(fd);
  }

  const text = buffer.toString('utf8');
  // 从中间截断时第一行是半截的，丢掉
  return start > 0 ? text.slice(text.indexOf('\n') + 1) : text;
}

export interface ReadLogsOptions {
  dir?: string;
  /** 最多返回多少条，默认 500 */
  limit?: number;
  /** 只看某一级别；不传等于全部 */
  level?: LogLevel;
  /** 每个文件最多读尾部多少字节，默认 256KB */
  maxBytesPerFile?: number;
}

function parseLine(line: string): LogEntry | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed) as Partial<LogEntry>;
    if (typeof parsed.t !== 'string' || typeof parsed.event !== 'string') return null;
    if (!isLogLevel(parsed.level)) return null;
    return parsed as LogEntry;
  } catch {
    return null;
  }
}

/** 最近的日志，新的在前。坏行直接跳过，不因为一行烂了就整页白屏 */
export function readRecentLogs(options: ReadLogsOptions = {}): LogEntry[] {
  const limit = options.limit && options.limit > 0 ? options.limit : 500;
  const maxBytes = options.maxBytesPerFile ?? 256 * 1024;
  const entries: LogEntry[] = [];

  for (const file of listLogFiles(options.dir)) {
    let text: string;
    try {
      text = readTail(join(options.dir ?? resolveLogDir(), file.name), maxBytes);
    } catch {
      continue;
    }

    const lines = text.split('\n');
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      const entry = parseLine(lines[i]!);
      if (!entry) continue;
      if (options.level && entry.level !== options.level) continue;
      entries.push(entry);
      if (entries.length >= limit) return entries;
    }
  }

  return entries;
}
