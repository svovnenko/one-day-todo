// Manual Jest mock for src/db/goalsRepo.ts (jest.setup.ts's
// jest.mock('@/db/goalsRepo')) -- an in-memory table. Removing a goal clears
// its link in the fake tasks table too, as the real repo's transaction does.
import type { Goal, GoalInput } from '../goalsRepo';

let goals: Goal[] = [];
let counter = 0;

function unlinkTasks(goalId: string): void {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- resolves to the tasksRepo mock jest.setup.ts registers
  const tasksRepo = require('@/db/tasksRepo') as { __unlinkGoal: (id: string) => void };
  tasksRepo.__unlinkGoal(goalId);
}

export function list(): Goal[] {
  return goals
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((g) => ({ ...g }));
}

export function add(input: GoalInput, sinceYear: number): Goal {
  const goal: Goal = {
    id: `mock-goal-${++counter}`,
    name: input.name,
    why: input.why,
    color: input.color,
    sinceYear,
    position: goals.reduce((max, g) => Math.max(max, g.position), 0) + 1,
    createdAt: Date.now(),
  };
  goals.push(goal);
  return { ...goal };
}

export function update(id: string, input: GoalInput): void {
  const goal = goals.find((g) => g.id === id);
  if (goal) Object.assign(goal, input);
}

export function remove(id: string): void {
  unlinkTasks(id);
  goals = goals.filter((g) => g.id !== id);
}

export function keepForYear(ids: string[]): void {
  const keep = new Set(ids);
  for (const goal of goals) if (!keep.has(goal.id)) unlinkTasks(goal.id);
  goals = goals.filter((g) => keep.has(g.id));
}

/** Test-only: empties the in-memory table. */
export function __reset(): void {
  goals = [];
  counter = 0;
}

/** Test-only: sets a goal's since_year, to simulate one kept from an earlier year. */
export function __setSinceYear(id: string, year: number): void {
  const goal = goals.find((g) => g.id === id);
  if (goal) goal.sinceYear = year;
}
