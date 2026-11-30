// The real migration, over a fake expo-sqlite that records what it's asked
// to run. Pins down spec 3.8 v10's v2 step: a fresh install and an existing
// v1 install both end up with the goals table and tasks.goal_id, and the
// ALTER shares a transaction with the version bump.
type Log = string[];

let mockLog: Log = [];
let mockVersion = 0;

const mockDb = {
  getFirstSync: () => ({ user_version: mockVersion }),
  execSync: (sql: string) => {
    mockLog.push(sql.replace(/\s+/g, ' ').trim());
  },
  withTransactionSync: (fn: () => void) => {
    mockLog.push('BEGIN');
    fn();
    mockLog.push('COMMIT');
  },
};

jest.mock('expo-sqlite', () => ({ openDatabaseSync: () => mockDb }));

function openAt(version: number): Log {
  mockLog = [];
  mockVersion = version;
  jest.isolateModules(() => {
    const { getDb } = jest.requireActual<typeof import('@/db/database')>('@/db/database');
    getDb();
  });
  return mockLog;
}

const createsGoals = (line: string) => line.startsWith('CREATE TABLE IF NOT EXISTS goals');

describe('migrations (spec 3.8 v10: schema v2)', () => {
  it('a fresh install creates v1, then runs v2 in one transaction with the version bump', () => {
    const log = openAt(0);

    expect(log.some((l) => l.includes('CREATE TABLE IF NOT EXISTS tasks'))).toBe(true);
    const begin = log.indexOf('BEGIN');
    const commit = log.indexOf('COMMIT');
    expect(begin).toBeGreaterThan(-1);
    const inTransaction = log.slice(begin, commit);
    expect(inTransaction.some(createsGoals)).toBe(true);
    expect(inTransaction.some((l) => l.includes('ALTER TABLE tasks ADD COLUMN goal_id TEXT NULL'))).toBe(true);
    expect(inTransaction).toContain('PRAGMA user_version = 2');
  });

  it('an existing v1 install gets only the v2 step', () => {
    const log = openAt(1);

    expect(log.some((l) => l.includes('CREATE TABLE IF NOT EXISTS tasks'))).toBe(false);
    expect(log.some(createsGoals)).toBe(true);
    expect(log.some((l) => l.includes('ADD COLUMN goal_id'))).toBe(true);
    expect(log).toContain('PRAGMA user_version = 2');
  });

  it('an up-to-date database runs nothing', () => {
    const log = openAt(2);

    expect(log.filter((l) => l !== 'PRAGMA journal_mode = WAL')).toEqual([]);
  });

  it('the goals table has the columns the spec lists', () => {
    const create = openAt(1).find(createsGoals) ?? '';

    for (const column of [
      'id TEXT PRIMARY KEY',
      'name TEXT NOT NULL',
      "why TEXT NOT NULL DEFAULT ''",
      'color TEXT NOT NULL',
      'since_year INTEGER NOT NULL',
      'position INTEGER NOT NULL',
      'created_at INTEGER NOT NULL',
    ]) {
      expect(create).toContain(column);
    }
  });
});
