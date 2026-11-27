import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema';

export type AppDb = ReturnType<typeof createDb>;

function createDb(path: string) {
  mkdirSync(dirname(path), { recursive: true });

  const sqlite = new Database(path);
  // WAL 提升并发读；外键默认关闭，必须显式打开
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('busy_timeout = 5000');

  return drizzle(sqlite, { schema });
}

// 开发模式热重载会重复执行模块，缓存到 globalThis 避免开多个连接
const globalForDb = globalThis as unknown as {
  __novelDb?: { instance: AppDb; path: string };
};

export function getDb(): AppDb {
  const path = process.env.DB_PATH ?? './data/app.db';
  if (!globalForDb.__novelDb || globalForDb.__novelDb.path !== path) {
    const instance = createDb(path);
    globalForDb.__novelDb = { instance, path };
  }
  return globalForDb.__novelDb.instance;
}

export function closeDb(): void {
  const holder = globalForDb.__novelDb;
  if (holder) {
    // drizzle 的底层连接挂在 $client 上
    (holder.instance.$client as Database.Database).close();
    globalForDb.__novelDb = undefined;
  }
}
