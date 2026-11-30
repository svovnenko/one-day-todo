import * as SQLite from 'expo-sqlite';

const DB_NAME = 'one-day-todo.db';
const SCHEMA_VERSION = 2;

let db: SQLite.SQLiteDatabase | null = null;

function migrate(database: SQLite.SQLiteDatabase) {
  const row = database.getFirstSync<{ user_version: number }>('PRAGMA user_version');
  const version = row?.user_version ?? 0;

  if (version < 1) {
    database.execSync(`
      CREATE TABLE IF NOT EXISTS tasks (
        id           TEXT PRIMARY KEY,
        text         TEXT NOT NULL,
        day          TEXT NOT NULL,
        position     INTEGER NOT NULL,
        carry_count  INTEGER NOT NULL DEFAULT 0,
        created_at   INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_tasks_day ON tasks(day, position);

      CREATE TABLE IF NOT EXISTS settings (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
  }

  // v2 (spec 3.8, year goals). One transaction with the version bump: if the
  // app died between the ALTER and the bump, the next launch would re-run the
  // ALTER and fail on the duplicate column.
  if (version < 2) {
    database.withTransactionSync(() => {
      database.execSync(`
        CREATE TABLE IF NOT EXISTS goals (
          id          TEXT PRIMARY KEY,
          name        TEXT NOT NULL,
          why         TEXT NOT NULL DEFAULT '',
          color       TEXT NOT NULL,
          since_year  INTEGER NOT NULL,
          position    INTEGER NOT NULL,
          created_at  INTEGER NOT NULL
        );
        ALTER TABLE tasks ADD COLUMN goal_id TEXT NULL;
      `);
      database.execSync(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    });
  }
}

/** Opens (once) and returns the app's SQLite database, running migrations. */
export function getDb(): SQLite.SQLiteDatabase {
  if (!db) {
    db = SQLite.openDatabaseSync(DB_NAME);
    db.execSync('PRAGMA journal_mode = WAL');
    migrate(db);
  }
  return db;
}
