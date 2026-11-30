import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import HomeScreen from '../app/index';
import * as goalsRepo from '@/db/goalsRepo';
import * as settingsRepo from '@/db/settingsRepo';
import * as tasksRepo from '@/db/tasksRepo';
import { useAppStore } from '@/store/useAppStore';
import { getAllFakeGoals, getAllFakeTasks, resetFakeRepos, setFakeGoalSinceYear } from './testUtils/fakeRepos';

// Spec 3.8 v10 "new year": once the logical year passes goalsYear, the goals
// are re-committed on a sheet. "Now" is Friday 2027-01-08 morning; the goals
// were set in 2026.
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
  useIsFocused: () => true,
}));

const BLUE = '#7E9CBB';
const TERRACOTTA = '#CF9A82';
const SAGE = '#9DB38F';
const TODAY = '2027-01-08';

function renderHome() {
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 320, height: 640 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <HomeScreen />
    </SafeAreaProvider>
  );
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2027, 0, 8, 9, 0)); // Friday morning, day mode
  resetFakeRepos();
  // The store is a module-level singleton; these are only ever cleared by user actions.
  useAppStore.setState({
    isReady: false,
    goals: [],
    catchUpTasks: [],
    catchUpDue: false,
    catchUpSheetVisible: false,
    newYearDue: false,
    newYearSheetVisible: false,
    carryPromptDue: false,
    carrySheetVisible: false,
    pendingBatch: null,
    completion: {},
  });
});

afterEach(() => {
  jest.useRealTimers();
});

/** Three goals set in 2026 (goalsYear 2026); Marathon has been kept since 2025. */
function seedLastYearsGoals() {
  settingsRepo.setGoalsYear(2026);
  const marathon = goalsRepo.add({ name: 'Marathon', why: 'for health', color: BLUE }, 2026);
  const apartment = goalsRepo.add({ name: 'Apartment', why: '', color: TERRACOTTA }, 2026);
  const spanish = goalsRepo.add({ name: 'Spanish', why: '', color: SAGE }, 2026);
  setFakeGoalSinceYear(marathon.id, 2025);
  return { marathon, apartment, spanish };
}

describe('the new-year check on rollover (spec 3.8 v10)', () => {
  it('the very first run records the year silently', async () => {
    const screen = await renderHome();
    await screen.findByText('Nothing here. Tap + to add.');

    expect(settingsRepo.getSettings().goalsYear).toBe(2027);
    expect(screen.queryByText('A new year')).toBeNull();
  });

  it('a new year with no goals: goalsYear moves on silently', async () => {
    settingsRepo.setGoalsYear(2026);
    const screen = await renderHome();
    await screen.findByText('Nothing here. Tap + to add.');

    expect(settingsRepo.getSettings().goalsYear).toBe(2027);
    expect(screen.queryByText('A new year')).toBeNull();
  });

  it('the same year with goals: no sheet', async () => {
    jest.setSystemTime(new Date(2026, 11, 31, 9, 0));
    seedLastYearsGoals();
    const screen = await renderHome();
    await screen.findByText('Nothing here. Tap + to add.');

    expect(screen.queryByText('A new year')).toBeNull();
    expect(settingsRepo.getSettings().goalsYear).toBe(2026);
  });

  it('a new year with goals: the sheet lists each goal with its why and since, all unselected', async () => {
    seedLastYearsGoals();
    const screen = await renderHome();

    expect(await screen.findByText('A new year')).toBeTruthy();
    expect(screen.getByText('Keep the goals that still matter.')).toBeTruthy();
    expect(screen.getAllByText('Marathon').length).toBeGreaterThan(0);
    expect(screen.getByText('for health · since 2025')).toBeTruthy();
    expect(screen.getAllByText('Apartment').length).toBeGreaterThan(0);
    expect(screen.getAllByText('since 2026')).toHaveLength(2); // Apartment and Spanish
    const rows = screen.getAllByRole('checkbox');
    expect(rows.map((r) => r.props.accessibilityState.checked)).toEqual([false, false, false]);
    expect(screen.getByText('Keep')).toBeTruthy();
    expect(screen.getByText('Let them go')).toBeTruthy();
  });

  it('a tap toggles ✓ and the button counts: Keep N', async () => {
    seedLastYearsGoals();
    const screen = await renderHome();
    await screen.findByText('A new year');

    const rows = screen.getAllByRole('checkbox');
    await fireEvent.press(rows[0]);
    await fireEvent.press(rows[2]);
    expect(screen.getByText('Keep 2')).toBeTruthy();
    await fireEvent.press(rows[2]);
    expect(screen.getByText('Keep 1')).toBeTruthy();
  });

  it('Keep 1 of 3: the other two are removed and their task links cleared; goalsYear moves on', async () => {
    const { marathon, apartment, spanish } = seedLastYearsGoals();
    tasksRepo.add(TODAY, 'run 1 mile', marathon.id);
    tasksRepo.add(TODAY, 'call the agent', apartment.id);
    tasksRepo.add(TODAY, 'flashcards', spanish.id);
    const screen = await renderHome();
    await screen.findByText('A new year');

    await fireEvent.press(screen.getAllByRole('checkbox')[0]);
    await fireEvent.press(screen.getByText('Keep 1'));

    expect(getAllFakeGoals().map((g) => [g.name, g.sinceYear])).toEqual([['Marathon', 2025]]);
    const links = Object.fromEntries(getAllFakeTasks().map((t) => [t.text, t.goalId]));
    expect(links).toEqual({ 'run 1 mile': marathon.id, 'call the agent': null, flashcards: null });
    expect(settingsRepo.getSettings().goalsYear).toBe(2027);
    expect(useAppStore.getState().goals.map((g) => g.name)).toEqual(['Marathon']);
    expect(screen.queryByText('A new year')).toBeNull();
    expect(screen.queryByTestId(`task-goal-dot-${getAllFakeTasks()[1].id}`)).toBeNull();
  });

  it('Let them go removes every goal and every link', async () => {
    const { marathon } = seedLastYearsGoals();
    tasksRepo.add(TODAY, 'run 1 mile', marathon.id);
    const screen = await renderHome();
    await screen.findByText('A new year');

    await fireEvent.press(screen.getByText('Let them go'));

    expect(getAllFakeGoals()).toEqual([]);
    expect(getAllFakeTasks()[0].goalId).toBeNull();
    expect(settingsRepo.getSettings().goalsYear).toBe(2027);
    expect(screen.queryByTestId('goals-line')).toBeNull();
  });

  it('a backdrop tap only closes it: nothing changes, and it shows again on the next open', async () => {
    seedLastYearsGoals();
    const screen = await renderHome();
    await screen.findByText('A new year');

    await fireEvent.press(screen.getByTestId('carry-sheet-backdrop'));

    expect(screen.queryByText('A new year')).toBeNull();
    expect(getAllFakeGoals()).toHaveLength(3);
    expect(settingsRepo.getSettings().goalsYear).toBe(2026);

    await act(async () => useAppStore.getState().runRollover()); // the next open
    expect(await screen.findByText('A new year')).toBeTruthy();
  });

  it('order: the catch-up sheet first, then the new year', async () => {
    seedLastYearsGoals();
    tasksRepo.add('2027-01-07', 'Call bank');
    const screen = await renderHome();

    expect(await screen.findByText('Left from last time')).toBeTruthy();
    expect(screen.queryByText('A new year')).toBeNull();

    await fireEvent.press(screen.getByText('Let them go'));

    expect(await screen.findByText('A new year')).toBeTruthy();
  });

  it('order: the new year before the evening sheet', async () => {
    jest.setSystemTime(new Date(2027, 0, 8, 21, 0)); // evening mode
    seedLastYearsGoals();
    tasksRepo.add(TODAY, 'Water plants');
    const screen = await renderHome();

    expect(await screen.findByText('A new year')).toBeTruthy();
    expect(screen.queryByText('Move unfinished to tomorrow?')).toBeNull();

    await fireEvent.press(screen.getByTestId('carry-sheet-backdrop'));

    expect(await screen.findByText('Move unfinished to tomorrow?')).toBeTruthy();
  });
});
