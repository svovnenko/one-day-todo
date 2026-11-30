import * as goalsRepo from '@/db/goalsRepo';
import * as tasksRepo from '@/db/tasksRepo';
import { useAppStore } from '@/store/useAppStore';
import { getAllFakeTasks, resetFakeRepos } from './testUtils/fakeRepos';

// Spec 3.8 v10 "Data rules (must hold everywhere)", through the real store
// over the in-memory fake repos. "Now" is Wednesday 2026-10-07; Tuesday the
// 6th holds catch-up tasks and Thursday the 8th is Tomorrow.
const TUE = '2026-10-06';
const WED = '2026-10-07';
const THU = '2026-10-08';

const blue = { why: '', color: '#7E9CBB' };
const sage = { why: '', color: '#9DB38F' };

function state() {
  return useAppStore.getState();
}

function linkOf(text: string): string | null | undefined {
  return getAllFakeTasks().find((t) => t.text === text)?.goalId;
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 9, 7, 10, 0)); // Wednesday, day mode
  resetFakeRepos();
  useAppStore.setState({
    catchUpTasks: [],
    catchUpDue: false,
    catchUpSheetVisible: false,
    carryPromptDue: false,
    carrySheetVisible: false,
    pendingBatch: null,
    completion: {},
    goals: [],
  });
});

afterEach(() => {
  state().commitPendingBatch(); // never leave a batch timer running into the next test
  jest.useRealTimers();
});

describe('removing a goal clears its link everywhere (spec 3.8)', () => {
  it('Today, Tomorrow, pending catch-up tasks and a task inside the pending Undo batch -- and nothing else', () => {
    const marathon = goalsRepo.add({ name: 'Marathon', ...blue }, 2026);
    const flat = goalsRepo.add({ name: 'Apartment', ...sage }, 2026);
    tasksRepo.add(WED, 'run 1 mile', marathon.id);
    const swiped = tasksRepo.add(WED, 'stretch', marathon.id);
    tasksRepo.add(THU, 'long run', marathon.id);
    tasksRepo.add(TUE, 'buy shoes', marathon.id);
    tasksRepo.add(WED, 'view a flat', flat.id);
    state().init();
    state().beginComplete(state().todayTasks.find((t) => t.id === swiped.id)!); // now in the Undo batch

    state().removeGoal(marathon.id);

    expect(state().goals.map((g) => g.name)).toEqual(['Apartment']);
    expect(state().todayTasks.map((t) => [t.text, t.goalId])).toEqual([
      ['run 1 mile', null],
      ['stretch', null],
      ['view a flat', flat.id],
    ]);
    expect(state().tomorrowTasks.map((t) => t.goalId)).toEqual([null]);
    expect(state().catchUpTasks.map((t) => t.goalId)).toEqual([null]);
    expect(linkOf('stretch')).toBeNull();
    expect(linkOf('view a flat')).toBe(flat.id);
  });

  it('Undo after the goal was removed brings the task back without a link', () => {
    const marathon = goalsRepo.add({ name: 'Marathon', ...blue }, 2026);
    tasksRepo.add(WED, 'run 1 mile', marathon.id);
    state().init();
    state().beginComplete(state().todayTasks[0]);

    state().removeGoal(marathon.id);
    state().undoPending();

    expect(state().pendingBatch).toBeNull();
    expect(state().todayTasks.map((t) => [t.text, t.goalId])).toEqual([['run 1 mile', null]]);
  });

  it('Undo with the goal still there brings the task back with its link', () => {
    const marathon = goalsRepo.add({ name: 'Marathon', ...blue }, 2026);
    tasksRepo.add(WED, 'run 1 mile', marathon.id);
    state().init();
    state().beginComplete(state().todayTasks[0]);

    state().undoPending();

    expect(state().todayTasks.map((t) => t.goalId)).toEqual([marathon.id]);
  });
});

describe('a moving task takes its link along (spec 3.8)', () => {
  it('evening Move N: the task keeps its link in Tomorrow', () => {
    jest.setSystemTime(new Date(2026, 9, 7, 20, 30)); // Wednesday evening, planning mode
    const marathon = goalsRepo.add({ name: 'Marathon', ...blue }, 2026);
    const task = tasksRepo.add(WED, 'run 1 mile', marathon.id);
    state().init();

    state().moveCarryOverTasks([task.id]);

    expect(state().tomorrowTasks.map((t) => [t.text, t.goalId])).toEqual([['run 1 mile', marathon.id]]);
  });

  it('catch-up Keep N: the task keeps its link in Today', () => {
    const marathon = goalsRepo.add({ name: 'Marathon', ...blue }, 2026);
    const task = tasksRepo.add(TUE, 'run 1 mile', marathon.id);
    state().init();

    state().keepCatchUpTasks([task.id]);

    expect(state().todayTasks.map((t) => [t.text, t.goalId])).toEqual([['run 1 mile', marathon.id]]);
  });
});

describe('duplicate-text merge (spec 3.4 + 3.8)', () => {
  function moveOnto(existingGoalId: string | null, movedGoalId: string | null) {
    jest.setSystemTime(new Date(2026, 9, 7, 20, 30));
    tasksRepo.add(THU, 'call bank', existingGoalId);
    const moved = tasksRepo.add(WED, 'call bank', movedGoalId);
    state().init();
    state().moveCarryOverTasks([moved.id]);
    return state().tomorrowTasks;
  }

  it('the existing task has no link: it takes the moved task’s link', () => {
    const marathon = goalsRepo.add({ name: 'Marathon', ...blue }, 2026);

    const tomorrow = moveOnto(null, marathon.id);

    expect(tomorrow.map((t) => [t.text, t.goalId])).toEqual([['call bank', marathon.id]]);
    expect(getAllFakeTasks()).toHaveLength(1);
  });

  it('both are linked: the existing link stays', () => {
    const marathon = goalsRepo.add({ name: 'Marathon', ...blue }, 2026);
    const flat = goalsRepo.add({ name: 'Apartment', ...sage }, 2026);

    const tomorrow = moveOnto(flat.id, marathon.id);

    expect(tomorrow.map((t) => t.goalId)).toEqual([flat.id]);
  });

  it('only the existing task is linked: it keeps its link', () => {
    const flat = goalsRepo.add({ name: 'Apartment', ...sage }, 2026);

    const tomorrow = moveOnto(flat.id, null);

    expect(tomorrow.map((t) => t.goalId)).toEqual([flat.id]);
  });
});
