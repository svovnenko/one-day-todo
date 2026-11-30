import * as Crypto from 'expo-crypto';

import { getDb } from './database';

/** Spec 3.8 v10: a year goal. Tasks reference it by id, so edits show everywhere at once. */
export type Goal = {
  id: string;
  name: string;
  why: string;
  color: string; // hex from theme.goalColors
  sinceYear: number; // the year it was first created; never changed by a re-commit
  position: number;
  createdAt: number; // epoch ms
};

export type GoalInput = { name: string; why: string; color: string };

type GoalRow = {
  id: string;
  name: string;
  why: string;
  color: string;
  since_year: number;
  position: number;
  created_at: number;
};

function fromRow(row: GoalRow): Goal {
  return {
    id: row.id,
    name: row.name,
    why: row.why,
    color: row.color,
    sinceYear: row.since_year,
    position: row.position,
    createdAt: row.created_at,
  };
}

/** All goals, in the order they were added. */
export function list(): Goal[] {
  return getDb().getAllSync<GoalRow>('SELECT * FROM goals ORDER BY position ASC').map(fromRow);
}

export function add(input: GoalInput, sinceYear: number): Goal {
  const db = getDb();
  const row = db.getFirstSync<{ maxPos: number | null }>('SELECT MAX(position) as maxPos FROM goals');
  const goal: Goal = {
    id: Crypto.randomUUID(),
    name: input.name,
    why: input.why,
    color: input.color,
    sinceYear,
    position: (row?.maxPos ?? 0) + 1,
    createdAt: Date.now(),
  };
  db.runSync(
    'INSERT INTO goals (id, name, why, color, since_year, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    goal.id,
    goal.name,
    goal.why,
    goal.color,
    goal.sinceYear,
    goal.position,
    goal.createdAt
  );
  return goal;
}

export function update(id: string, input: GoalInput): void {
  getDb().runSync('UPDATE goals SET name = ?, why = ?, color = ? WHERE id = ?', input.name, input.why, input.color, id);
}

// Explicit unlinking rather than ON DELETE SET NULL, so it never depends on
// PRAGMA foreign_keys being on (spec 3.8: every task loses the link).
function removeUnlinked(id: string): void {
  const db = getDb();
  db.runSync('UPDATE tasks SET goal_id = NULL WHERE goal_id = ?', id);
  db.runSync('DELETE FROM goals WHERE id = ?', id);
}

/** Done / Let it go: removes the goal and clears its link from every task, in one transaction. */
export function remove(id: string): void {
  getDb().withTransactionSync(() => removeUnlinked(id));
}

/** New-year re-commit: keeps `ids` (since_year unchanged) and removes every other goal with unlinking, in one transaction. */
export function keepForYear(ids: string[]): void {
  const keep = new Set(ids);
  const db = getDb();
  db.withTransactionSync(() => {
    for (const goal of list()) {
      if (!keep.has(goal.id)) removeUnlinked(goal.id);
    }
  });
}
