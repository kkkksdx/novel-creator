import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { closeDb, getDb } from '../src/server/db/client';

const db = getDb();

try {
  migrate(db, { migrationsFolder: './drizzle' });
  console.log('迁移完成：' + (process.env.DB_PATH ?? './data/app.db'));
} finally {
  closeDb();
}
