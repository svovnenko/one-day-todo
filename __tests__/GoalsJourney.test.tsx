import { act, fireEvent, render } from '@testing-library/react-native';
import { Alert, StyleSheet, type ViewStyle } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import HomeScreen from '../app/index';
import GoalScreen from '../app/settings/goal';
import GoalsScreen from '../app/settings/goals';
import * as tasksRepo from '@/db/tasksRepo';
import { useAppStore } from '@/store/useAppStore';
import { getAllFakeTasks, resetFakeRepos } from './testUtils/fakeRepos';

// Spec 3.8 v10 end to end (TASK_15 section 7): the main screen with the
// Settings goal screen open over it, as in the app, where Settings is a modal.
// Leaving the goal screen is unmounting it.
let mockParams: { id?: string } = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => mockParams,
  useIsFocused: () => true,
}));

const TODAY = '2026-10-07';
const TOMORROW = '2026-10-08';
const BLUE = '#7E9CBB';
const TERRACOTTA = '#CF9A82';
const SAGE = '#9DB38F';

function Tree({ goalScreen }: { goalScreen: 'none' | 'goal' | 'goals' }) {
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 320, height: 640 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <HomeScreen />
      {goalScreen === 'goal' ? <GoalScreen /> : null}
      {goalScreen === 'goals' ? <GoalsScreen /> : null}
    </SafeAreaProvider>
  );
}

function renderTree(goalScreen: 'none' | 'goal' | 'goals' = 'none') {
  return render(<Tree goalScreen={goalScreen} />);
}

type Screen = Awaited<ReturnType<typeof renderTree>>;

function dotColor(screen: Screen, taskId: string): unknown {
  const dot = screen.getByTestId(`task-goal-dot-${taskId}`);
  return StyleSheet.flatten(dot.props.style as ViewStyle)?.backgroundColor;
}

function taskId(text: string): string {
  const task = getAllFakeTasks().find((t) => t.text === text);
  if (!task) throw new Error(`no task "${text}"`);
  return task.id;
}

let alertSpy: jest.SpyInstance;

function pressAlertButton(label: string) {
  const buttons = alertSpy.mock.calls[0][2] as { text: string; onPress?: () => void }[];
  buttons.find((b) => b.text === label)?.onPress?.();
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 9, 7, 10, 0)); // Wednesday, day mode
  resetFakeRepos();
  mockParams = {};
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
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

afterEach(() => {
  alertSpy.mockRestore();
  jest.useRealTimers();
});

/** The evening (planning mode) with today's evening sheet already decided, so no sheet covers the lists. */
function eveningWithoutSheet() {
  jest.setSystemTime(new Date(2026, 9, 7, 20, 30));
  resetFakeRepos({ lastCarryPromptDate: TODAY });
}

async function showTomorrow(screen: Screen) {
  await fireEvent.press(screen.getByText(/^Tomorrow · /));
}

it('add a goal: it appears in the line under the date', async () => {
  const screen = await renderTree('goal');
  await screen.findByText('Nothing here. Tap + to add.');
  expect(screen.queryByTestId('goals-line')).toBeNull();

  await fireEvent.changeText(screen.getByLabelText('Name'), 'Marathon');
  await fireEvent.changeText(screen.getByLabelText('Why'), 'for health');
  await fireEvent.press(screen.getByText('Add'));

  expect(screen.getByTestId('goals-line')).toBeTruthy();
  expect(screen.getAllByText('Marathon').length).toBeGreaterThan(0);
});

it('add a task with a chip selected: it shows the dot; without one: no dot', async () => {
  const screen = await renderTree();
  await screen.findByText('Nothing here. Tap + to add.');
  await act(async () => {
    useAppStore.getState().addGoal({ name: 'Marathon', why: '', color: BLUE });
  });

  await fireEvent.press(screen.getByLabelText('Add task'));
  const input = screen.getByPlaceholderText('New task');
  await fireEvent.press(screen.getByRole('button', { name: 'Marathon' }));
  await fireEvent.changeText(input, 'run 1 mile');
  await fireEvent(input, 'submitEditing');
  await fireEvent.press(screen.getByRole('button', { name: 'Marathon' })); // deselect
  await fireEvent.changeText(input, 'dentist');
  await fireEvent(input, 'submitEditing');

  expect(dotColor(screen, taskId('run 1 mile'))).toBe(BLUE);
  expect(screen.queryByTestId(`task-goal-dot-${taskId('dentist')}`)).toBeNull();
});

it('Done, confirmed: the dot leaves the task in Today and in Tomorrow', async () => {
  eveningWithoutSheet();
  useAppStore.getState().init();
  useAppStore.getState().addGoal({ name: 'Marathon', why: '', color: BLUE });
  const marathon = useAppStore.getState().goals[0];
  const today = tasksRepo.add(TODAY, 'run 1 mile', marathon.id);
  const tomorrow = tasksRepo.add(TOMORROW, 'long run', marathon.id);
  mockParams = { id: marathon.id };
  const screen = await renderTree('goal');
  expect(dotColor(screen, tomorrow.id)).toBe(BLUE); // planning mode opens on Tomorrow

  await fireEvent.press(screen.getByText('Done'));
  await act(async () => pressAlertButton('Done'));
  await screen.rerender(<Tree goalScreen="none" />); // the goal screen goes back

  expect(screen.queryByTestId(`task-goal-dot-${tomorrow.id}`)).toBeNull();
  expect(screen.queryByTestId('goals-line')).toBeNull();
  await fireEvent.press(screen.getByText(/^Today · /));
  expect(screen.getByText('run 1 mile')).toBeTruthy();
  expect(screen.queryByTestId(`task-goal-dot-${today.id}`)).toBeNull();
});

it("edit a goal's colour: every dot changes when the goal screen is left", async () => {
  useAppStore.getState().init();
  useAppStore.getState().addGoal({ name: 'Apartment', why: '', color: TERRACOTTA });
  const apartment = useAppStore.getState().goals[0];
  const first = tasksRepo.add(TODAY, 'call the agent', apartment.id);
  const second = tasksRepo.add(TODAY, 'pack books', apartment.id);
  mockParams = { id: apartment.id };
  const screen = await renderTree('goal');
  expect(dotColor(screen, first.id)).toBe(TERRACOTTA);

  await fireEvent.press(screen.getByLabelText('Sage'));
  await screen.rerender(<Tree goalScreen="none" />);

  expect(dotColor(screen, first.id)).toBe(SAGE);
  expect(dotColor(screen, second.id)).toBe(SAGE);
});

it('move a linked task in the evening: it keeps its dot in Tomorrow', async () => {
  jest.setSystemTime(new Date(2026, 9, 7, 20, 30)); // planning mode: the evening sheet is due
  useAppStore.getState().init();
  useAppStore.getState().addGoal({ name: 'Marathon', why: '', color: BLUE });
  const marathon = useAppStore.getState().goals[0];
  tasksRepo.add(TODAY, 'run 1 mile', marathon.id);
  const screen = await renderTree();
  await screen.findByText('Move unfinished to tomorrow?');

  await fireEvent.press(screen.getAllByRole('checkbox')[0]);
  await fireEvent.press(screen.getByText('Move 1'));
  await showTomorrow(screen);

  const moved = getAllFakeTasks().find((t) => t.day === TOMORROW);
  expect(moved?.goalId).toBe(marathon.id);
  expect(dotColor(screen, moved!.id)).toBe(BLUE);
});

it('a 4th goal is impossible: Settings -> Goals has no Add goal row at 3', async () => {
  useAppStore.getState().init();
  for (const name of ['Marathon', 'Apartment', 'Spanish']) {
    useAppStore.getState().addGoal({ name, why: '', color: BLUE });
  }
  const screen = await renderTree('goals');

  expect(screen.queryByText('Add goal')).toBeNull();
});
