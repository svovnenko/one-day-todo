import { act, fireEvent, render } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import GoalScreen from '../app/settings/goal';
import GoalsScreen from '../app/settings/goals';
import SettingsScreen from '../app/settings/index';
import * as goalsRepo from '@/db/goalsRepo';
import * as tasksRepo from '@/db/tasksRepo';
import { useAppStore } from '@/store/useAppStore';
import { getAllFakeGoals, getAllFakeTasks, resetFakeRepos, setFakeGoalSinceYear } from './testUtils/fakeRepos';

// Spec 3.8 v10: Settings -> Goals -> Goal. The router is mocked; each screen
// renders on its own, as it would on top of the nested settings stack.
const mockPush = jest.fn();
const mockBack = jest.fn();
let mockParams: { id?: string } = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: mockBack }),
  useLocalSearchParams: () => mockParams,
}));

const BLUE = '#7E9CBB';
const TERRACOTTA = '#CF9A82';
const SAGE = '#9DB38F';

function wrap(node: React.ReactElement) {
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 320, height: 640 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      {node}
    </SafeAreaProvider>
  );
}

let alertSpy: jest.SpyInstance;

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 9, 7, 10, 0)); // 2026, day mode
  resetFakeRepos();
  mockPush.mockClear();
  mockBack.mockClear();
  mockParams = {};
  useAppStore.setState({ goals: [], catchUpTasks: [], pendingBatch: null, completion: {} });
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

afterEach(() => {
  alertSpy.mockRestore();
  jest.useRealTimers();
});

/** Seeds goals in the fake repo and loads them (and the logical date) into the store. */
function seed(...goals: { name: string; why?: string; color?: string }[]) {
  const added = goals.map((g) => goalsRepo.add({ name: g.name, why: g.why ?? '', color: g.color ?? BLUE }, 2026));
  useAppStore.getState().init();
  return added;
}

function pressAlertButton(label: string) {
  const buttons = alertSpy.mock.calls[0][2] as { text: string; onPress?: () => void }[];
  buttons.find((b) => b.text === label)?.onPress?.();
}

describe('Settings: the GOALS row', () => {
  it('shows "0 of 3 ›" with no goals', async () => {
    seed();
    const screen = await wrap(<SettingsScreen />);

    expect(screen.getByText('0 of 3 ›')).toBeTruthy();
  });

  it('shows the count and opens Settings -> Goals', async () => {
    seed({ name: 'Marathon' }, { name: 'Apartment', color: TERRACOTTA });
    const screen = await wrap(<SettingsScreen />);

    expect(screen.getByText('2 of 3 ›')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Goals, 2 of 3'));
    expect(mockPush).toHaveBeenCalledWith('/settings/goals');
  });
});

describe('Settings -> Goals', () => {
  it('lists each goal with its why, and `since` only for a goal kept from an earlier year', async () => {
    const [marathon] = seed({ name: 'Marathon', why: 'for health' }, { name: 'Apartment', why: 'a home of our own' });
    setFakeGoalSinceYear(marathon.id, 2025);
    useAppStore.getState().init();
    const screen = await wrap(<GoalsScreen />);

    expect(screen.getByText('Marathon')).toBeTruthy();
    expect(screen.getByText('for health · since 2025')).toBeTruthy();
    expect(screen.getByText('a home of our own')).toBeTruthy();
    expect(screen.getByText('Up to 3 goals. They show under the date as a quiet reminder of why.')).toBeTruthy();
  });

  it('a row opens its goal screen', async () => {
    const [marathon] = seed({ name: 'Marathon' });
    const screen = await wrap(<GoalsScreen />);

    await fireEvent.press(screen.getByLabelText('Marathon'));

    expect(mockPush).toHaveBeenCalledWith({ pathname: '/settings/goal', params: { id: marathon.id } });
  });

  it('`Add goal` shows while there are fewer than 3 and opens an empty goal screen', async () => {
    seed({ name: 'Marathon' });
    const screen = await wrap(<GoalsScreen />);

    await fireEvent.press(screen.getByText('Add goal'));

    expect(mockPush).toHaveBeenCalledWith('/settings/goal');
  });

  it('with 3 goals there is no `Add goal` row: a 4th goal is impossible', async () => {
    seed({ name: 'One' }, { name: 'Two' }, { name: 'Three' });
    const screen = await wrap(<GoalsScreen />);

    expect(screen.queryByText('Add goal')).toBeNull();
    expect(useAppStore.getState().addGoal({ name: 'Four', why: '', color: SAGE })).toBe(false);
    expect(getAllFakeGoals()).toHaveLength(3);
  });
});

describe('the goal screen: adding', () => {
  it('defaults to the first colour no other goal uses', async () => {
    seed({ name: 'Marathon', color: BLUE });
    const screen = await wrap(<GoalScreen />);

    expect(screen.getByLabelText('Faded terracotta').props.accessibilityState.selected).toBe(true);
    expect(screen.getByLabelText('Dusty blue').props.accessibilityState.selected).toBe(false);
  });

  it('an empty name is invalid: Add saves nothing and stays', async () => {
    seed();
    const screen = await wrap(<GoalScreen />);

    await fireEvent.press(screen.getByText('Add'));

    expect(getAllFakeGoals()).toEqual([]);
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('Add saves name, why and colour, records the year, and goes back', async () => {
    seed();
    const screen = await wrap(<GoalScreen />);

    await fireEvent.changeText(screen.getByLabelText('Name'), 'Marathon');
    await fireEvent.changeText(screen.getByLabelText('Why'), 'for health');
    await fireEvent.press(screen.getByLabelText('Sage'));
    await fireEvent.press(screen.getByText('Add'));

    expect(getAllFakeGoals().map((g) => [g.name, g.why, g.color, g.sinceYear])).toEqual([
      ['Marathon', 'for health', SAGE, 2026],
    ]);
    expect(useAppStore.getState().settings.goalsYear).toBe(2026);
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('name and why start in lowercase and save as typed (spec 3.8 v10.1)', async () => {
    seed();
    const screen = await wrap(<GoalScreen />);

    expect(screen.getByLabelText('Name').props.autoCapitalize).toBe('none');
    expect(screen.getByLabelText('Why').props.autoCapitalize).toBe('none');
    await fireEvent.changeText(screen.getByLabelText('Name'), 'marathon');
    await fireEvent.changeText(screen.getByLabelText('Why'), 'for health');
    await fireEvent.press(screen.getByText('Add'));

    expect(getAllFakeGoals().map((g) => [g.name, g.why])).toEqual([['marathon', 'for health']]);
  });

  it('the name counter shows n / 16', async () => {
    seed();
    const screen = await wrap(<GoalScreen />);

    await fireEvent.changeText(screen.getByLabelText('Name'), 'Marathon');

    expect(screen.getByText('8 / 16')).toBeTruthy();
  });
});

describe('the goal screen: editing', () => {
  it('changes save when leaving the screen, and every dot follows', async () => {
    const [marathon] = seed({ name: 'Marathon', why: 'for health', color: BLUE });
    mockParams = { id: marathon.id };
    const screen = await wrap(<GoalScreen />);

    await fireEvent.changeText(screen.getByLabelText('Name'), 'Half marathon');
    await fireEvent.press(screen.getByLabelText('Sage'));
    expect(getAllFakeGoals()[0].name).toBe('Marathon'); // nothing saved yet
    await act(async () => screen.unmount());

    expect(getAllFakeGoals().map((g) => [g.name, g.color])).toEqual([['Half marathon', SAGE]]);
    expect(useAppStore.getState().goals[0].color).toBe(SAGE);
  });

  it('opens with the stored colour selected; going back leaves it everywhere (TASK_16 #3)', async () => {
    const [ololo] = seed({ name: 'Marathon', color: BLUE }, { name: 'Ololo', color: SAGE }).slice(1);
    mockParams = { id: ololo.id };
    const screen = await wrap(<GoalScreen />);

    expect(screen.getByLabelText('Sage').props.accessibilityState.selected).toBe(true);
    expect(screen.getByLabelText('Faded terracotta').props.accessibilityState.selected).toBe(false);
    expect(screen.getByLabelText('Dusty blue').props.accessibilityState.selected).toBe(false);
    await act(async () => screen.unmount());

    expect(getAllFakeGoals().find((g) => g.id === ololo.id)?.color).toBe(SAGE);
    expect(useAppStore.getState().goals.find((g) => g.id === ololo.id)?.color).toBe(SAGE);
  });

  it('a goal that loads after the screen mounts still shows (and keeps) its own values', async () => {
    const ololo = goalsRepo.add({ name: 'Ololo', why: 'because', color: SAGE }, 2026);
    useAppStore.setState({ goals: [] }); // not loaded yet when the screen first renders
    mockParams = { id: ololo.id };
    const screen = await wrap(<GoalScreen />);

    await act(async () => useAppStore.getState().init());

    expect(screen.getByLabelText('Name').props.value).toBe('Ololo');
    expect(screen.getByLabelText('Why').props.value).toBe('because');
    expect(screen.getByLabelText('Sage').props.accessibilityState.selected).toBe(true);
    await act(async () => screen.unmount());
    expect(getAllFakeGoals().map((g) => [g.name, g.why, g.color])).toEqual([['Ololo', 'because', SAGE]]);
  });

  it('only changed fields are written: editing the why keeps the stored colour', async () => {
    const [ololo] = seed({ name: 'Ololo', why: '', color: SAGE });
    mockParams = { id: ololo.id };
    const screen = await wrap(<GoalScreen />);

    await fireEvent.changeText(screen.getByLabelText('Why'), 'for fun');
    useAppStore.getState().updateGoal(ololo.id, { name: 'Ololo', why: '', color: TERRACOTTA }); // changed elsewhere meanwhile
    await act(async () => screen.unmount());

    expect(getAllFakeGoals().map((g) => [g.why, g.color])).toEqual([['for fun', TERRACOTTA]]);
  });

  it('an emptied name is shown invalid and not saved', async () => {
    const [marathon] = seed({ name: 'Marathon' });
    mockParams = { id: marathon.id };
    const screen = await wrap(<GoalScreen />);

    await fireEvent.changeText(screen.getByLabelText('Name'), '');
    await act(async () => screen.unmount());

    expect(getAllFakeGoals()[0].name).toBe('Marathon');
  });

  it('shows `Since <year>` for a goal kept from an earlier year', async () => {
    const [marathon] = seed({ name: 'Marathon' });
    setFakeGoalSinceYear(marathon.id, 2025);
    useAppStore.getState().init();
    mockParams = { id: marathon.id };
    const screen = await wrap(<GoalScreen />);

    expect(screen.getByText('Since 2025')).toBeTruthy();
  });

  it('Done asks first; confirming removes the goal, unlinks its tasks, goes back, and asks nothing else', async () => {
    const [marathon] = seed({ name: 'Marathon' });
    tasksRepo.add('2026-10-07', 'run 1 mile', marathon.id);
    useAppStore.getState().init();
    mockParams = { id: marathon.id };
    const screen = await wrap(<GoalScreen />);

    await fireEvent.press(screen.getByText('Done'));
    expect(alertSpy.mock.calls[0][0]).toBe('Mark "Marathon" as done?');
    expect(getAllFakeGoals()).toHaveLength(1); // nothing yet

    await act(async () => pressAlertButton('Done'));
    await act(async () => screen.unmount()); // leaving must not write the goal back

    expect(getAllFakeGoals()).toEqual([]);
    expect(getAllFakeTasks()[0].goalId).toBeNull();
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(alertSpy).toHaveBeenCalledTimes(1); // no "set a new goal?" prompt
  });

  it('Let it go asks first; Cancel keeps the goal', async () => {
    const [marathon] = seed({ name: 'Marathon' });
    mockParams = { id: marathon.id };
    const screen = await wrap(<GoalScreen />);

    await fireEvent.press(screen.getByText('Let it go'));
    expect(alertSpy.mock.calls[0][0]).toBe('Let "Marathon" go?');
    await act(async () => pressAlertButton('Cancel'));

    expect(getAllFakeGoals()).toHaveLength(1);
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('Let it go, confirmed, removes the goal', async () => {
    const [marathon] = seed({ name: 'Marathon' });
    mockParams = { id: marathon.id };
    const screen = await wrap(<GoalScreen />);

    await fireEvent.press(screen.getByText('Let it go'));
    await act(async () => pressAlertButton('Let it go'));

    expect(getAllFakeGoals()).toEqual([]);
    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});
