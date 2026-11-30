// The real goalsRepo over a fake database that records statements and serves
// a small in-memory goals table. Pins down spec 3.8 v10's rule that removing a
// goal clears every task's link explicitly, in the same transaction, without
// relying on PRAGMA foreign_keys.
type Call = { sql: string; params: unknown[] };

let mockCalls: Call[] = [];
let mockGoalRows: Record<string, unknown>[] = [];
let mockUuid = 0;

const norm = (sql: string) => sql.replace(/\s+/g, ' ').trim();

const mockDb = {
  getAllSync: (sql: string) => (sql.includes('FROM goals') ? mockGoalRows : []),
  getFirstSync: () => ({ maxPos: mockGoalRows.reduce((m, r) => Math.max(m, r.position as number), 0) || null }),
  runSync: (sql: string, ...params: unknown[]) => {
    mockCalls.push({ sql: norm(sql), params });
  },
  withTransactionSync: (fn: () => void) => {
    mockCalls.push({ sql: 'BEGIN', params: [] });
    fn();
    mockCalls.push({ sql: 'COMMIT', params: [] });
  },
};

jest.mock('@/db/database', () => ({ getDb: () => mockDb }));
jest.mock('expo-crypto', () => ({ randomUUID: () => `uuid-${++mockUuid}` }));

const repo = jest.requireActual<typeof import('@/db/goalsRepo')>('@/db/goalsRepo');

function row(id: string, position: number) {
  return { id, name: id, why: '', color: '#7E9CBB', since_year: 2026, position, created_at: 0 };
}

beforeEach(() => {
  mockCalls = [];
  mockGoalRows = [];
  mockUuid = 0;
});

describe('goalsRepo (spec 3.8 v10)', () => {
  it('remove: unlinks every task, then deletes the goal, in one transaction', () => {
    repo.remove('g1');

    expect(mockCalls).toEqual([
      { sql: 'BEGIN', params: [] },
      { sql: 'UPDATE tasks SET goal_id = NULL WHERE goal_id = ?', params: ['g1'] },
      { sql: 'DELETE FROM goals WHERE id = ?', params: ['g1'] },
      { sql: 'COMMIT', params: [] },
    ]);
  });

  it('keepForYear: removes (with unlinking) only the goals not kept, all in one transaction', () => {
    mockGoalRows = [row('a', 1), row('b', 2), row('c', 3)];

    repo.keepForYear(['b']);

    expect(mockCalls).toEqual([
      { sql: 'BEGIN', params: [] },
      { sql: 'UPDATE tasks SET goal_id = NULL WHERE goal_id = ?', params: ['a'] },
      { sql: 'DELETE FROM goals WHERE id = ?', params: ['a'] },
      { sql: 'UPDATE tasks SET goal_id = NULL WHERE goal_id = ?', params: ['c'] },
      { sql: 'DELETE FROM goals WHERE id = ?', params: ['c'] },
      { sql: 'COMMIT', params: [] },
    ]);
  });

  it("keepForYear never touches since_year (it stays the goal's first year)", () => {
    mockGoalRows = [row('a', 1)];

    repo.keepForYear(['a']);

    expect(mockCalls.some((c) => c.sql.includes('since_year'))).toBe(false);
  });

  it('add: appends after the last position and records the since year', () => {
    mockGoalRows = [row('a', 1), row('b', 2)];

    const goal = repo.add({ name: 'Marathon', why: 'for health', color: '#7E9CBB' }, 2026);

    expect(goal).toMatchObject({ id: 'uuid-1', name: 'Marathon', why: 'for health', sinceYear: 2026, position: 3 });
    expect(mockCalls[0].params).toEqual(['uuid-1', 'Marathon', 'for health', '#7E9CBB', 2026, 3, expect.any(Number)]);
  });

  it('list maps rows to goals, in position order as the query asks', () => {
    mockGoalRows = [row('a', 1)];

    expect(repo.list()).toEqual([
      { id: 'a', name: 'a', why: '', color: '#7E9CBB', sinceYear: 2026, position: 1, createdAt: 0 },
    ]);
  });
});
