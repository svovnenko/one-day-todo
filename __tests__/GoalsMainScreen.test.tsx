import { act, fireEvent, render, within } from '@testing-library/react-native';
import { StyleSheet, type ViewStyle } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import HomeScreen from '../app/index';
import * as goalsRepo from '@/db/goalsRepo';
import * as tasksRepo from '@/db/tasksRepo';
import { useAppStore } from '@/store/useAppStore';
import { darkColors, lightColors } from '@/theme';
import { resetFakeRepos } from './testUtils/fakeRepos';

// Spec 3.8 v10 on the main screen: the goals line under the date, the dot
// column in task rows, and the same dot in the move sheet.
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
  useIsFocused: () => true,
}));

const WED = '2026-10-07';
const BLUE = '#7E9CBB';
const SAGE = '#9DB38F';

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

function styleOf(element: { props: Record<string, unknown> }): ViewStyle {
  return StyleSheet.flatten(element.props.style as ViewStyle) ?? {};
}

function dotColor(element: { props: Record<string, unknown> }): unknown {
  return StyleSheet.flatten(element.props.style as ViewStyle)?.backgroundColor;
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
  jest.useRealTimers();
});

describe('the goals line (spec 3.8)', () => {
  it('lists each goal by name under the date', async () => {
    goalsRepo.add({ name: 'Marathon', why: 'for health', color: BLUE }, 2026);
    goalsRepo.add({ name: 'Apartment', why: '', color: SAGE }, 2026);
    const screen = await renderHome();

    expect(await screen.findByTestId('goals-line')).toBeTruthy();
    expect(screen.getByText('Marathon')).toBeTruthy();
    expect(screen.getByText('Apartment')).toBeTruthy();
    expect(screen.queryByText('for health')).toBeNull(); // the why lives in Settings, not here
    expect(screen.queryByText(/2026/)).toBeNull(); // no year shown
  });

  it('is part of a solid header above a clipped list, so tasks never scroll under it (TASK_16 #4)', async () => {
    goalsRepo.add({ name: 'Ololo', why: '', color: SAGE }, 2026);
    for (let i = 1; i <= 10; i++) tasksRepo.add(WED, `task ${i}`);
    const screen = await renderHome();
    const header = await screen.findByTestId('header');
    const listArea = screen.getByTestId('list-area');

    expect(within(header).getByTestId('goals-line')).toBeTruthy(); // in the header's normal flow
    const headerStyle = styleOf(header);
    expect(headerStyle.position).toBeUndefined(); // not absolutely positioned
    expect(headerStyle.backgroundColor).toBe(lightColors.background);
    expect(headerStyle.zIndex).toBe(1);
    expect(header.parent).toBe(listArea.parent); // siblings: the list starts below the header
    expect(styleOf(listArea).overflow).toBe('hidden');

    await fireEvent.press(screen.getByLabelText('Add task')); // keyboard open: same structure
    expect(styleOf(screen.getByTestId('list-area')).overflow).toBe('hidden');

    await act(async () => useAppStore.getState().updateAppearance('dark'));
    const darkHeader = styleOf(screen.getByTestId('header'));
    expect(darkHeader.backgroundColor).toBe(darkColors.background);
  });

  it('is absent with no goals', async () => {
    const screen = await renderHome();

    await screen.findByText('Nothing here. Tap + to add.');
    expect(screen.queryByTestId('goals-line')).toBeNull();
  });
});

describe('task rows (spec 3.8)', () => {
  it("a linked task shows the goal's dot; an unlinked one shows none", async () => {
    const marathon = goalsRepo.add({ name: 'Marathon', why: '', color: BLUE }, 2026);
    const linked = tasksRepo.add(WED, 'run 1 mile', marathon.id);
    const plain = tasksRepo.add(WED, 'dentist');
    const screen = await renderHome();
    await screen.findByText('run 1 mile');

    expect(dotColor(screen.getByTestId(`task-goal-dot-${linked.id}`))).toBe(BLUE);
    expect(screen.queryByTestId(`task-goal-dot-${plain.id}`)).toBeNull();
  });

  it("the dot reads the goal's colour live: changing the goal repaints it", async () => {
    const marathon = goalsRepo.add({ name: 'Marathon', why: '', color: BLUE }, 2026);
    const linked = tasksRepo.add(WED, 'run 1 mile', marathon.id);
    const screen = await renderHome();
    await screen.findByText('run 1 mile');

    await act(async () => {
      useAppStore.setState({ goals: useAppStore.getState().goals.map((g) => ({ ...g, color: SAGE })) });
    });

    expect(dotColor(screen.getByTestId(`task-goal-dot-${linked.id}`))).toBe(SAGE);
  });

  it('removing the goal takes the dot away at once', async () => {
    const marathon = goalsRepo.add({ name: 'Marathon', why: '', color: BLUE }, 2026);
    const linked = tasksRepo.add(WED, 'run 1 mile', marathon.id);
    const screen = await renderHome();
    await screen.findByText('run 1 mile');

    await act(async () => useAppStore.getState().removeGoal(marathon.id));

    expect(screen.queryByTestId(`task-goal-dot-${linked.id}`)).toBeNull();
    expect(screen.queryByTestId('goals-line')).toBeNull();
  });
});

describe('the move sheet (spec 3.8)', () => {
  it('shows the same dot before a linked row', async () => {
    jest.setSystemTime(new Date(2026, 9, 7, 20, 30)); // planning mode: the evening sheet is due
    const marathon = goalsRepo.add({ name: 'Marathon', why: '', color: BLUE }, 2026);
    const linked = tasksRepo.add(WED, 'run 1 mile', marathon.id);
    const plain = tasksRepo.add(WED, 'dentist');
    const screen = await renderHome();
    await screen.findByText('Move unfinished to tomorrow?');

    expect(dotColor(screen.getByTestId(`sheet-goal-dot-${linked.id}`))).toBe(BLUE);
    expect(screen.queryByTestId(`sheet-goal-dot-${plain.id}`)).toBeNull();
  });
});
