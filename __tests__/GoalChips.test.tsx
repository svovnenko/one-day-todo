import { act, fireEvent, render } from '@testing-library/react-native';
import { Keyboard } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import HomeScreen from '../app/index';
import * as goalsRepo from '@/db/goalsRepo';
import { useAppStore } from '@/store/useAppStore';
import { getAllFakeTasks, resetFakeRepos } from './testUtils/fakeRepos';

// Spec 3.8 v10, linking while adding: the `Why` chip row above the input.
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
  useIsFocused: () => true,
}));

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

type Screen = Awaited<ReturnType<typeof renderHome>>;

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

function seedGoals() {
  const marathon = goalsRepo.add({ name: 'Marathon', why: 'for health', color: '#7E9CBB' }, 2026);
  const flat = goalsRepo.add({ name: 'Apartment', why: '', color: '#CF9A82' }, 2026);
  return { marathon, flat };
}

async function openInput(screen: Screen) {
  await fireEvent.press(screen.getByLabelText('Add task'));
}

async function submit(screen: Screen, text: string) {
  const input = screen.getByPlaceholderText('New task');
  await fireEvent.changeText(input, text);
  await fireEvent(input, 'submitEditing');
}

function goalOf(text: string) {
  return getAllFakeTasks().find((t) => t.text === text)?.goalId;
}

function chip(screen: Screen, name: string) {
  return screen.getByRole('button', { name });
}

it('with no goals there is no chip row', async () => {
  const screen = await renderHome();
  await openInput(screen);

  expect(screen.queryByText('Why')).toBeNull();
});

it('with goals, a Why label and one chip per goal; nothing is selected at first', async () => {
  seedGoals();
  const screen = await renderHome();
  await openInput(screen);

  expect(screen.getByText('Why')).toBeTruthy();
  expect(chip(screen, 'Marathon').props.accessibilityState.selected).toBe(false);
  expect(chip(screen, 'Apartment').props.accessibilityState.selected).toBe(false);
});

it('no chip selected: the task has no link', async () => {
  seedGoals();
  const screen = await renderHome();
  await openInput(screen);

  await submit(screen, 'dentist');

  expect(goalOf('dentist')).toBeNull();
});

it('a selected chip links the task, then resets: the next task has no link (spec 3.8 v10.1)', async () => {
  const { marathon } = seedGoals();
  const screen = await renderHome();
  await openInput(screen);

  await fireEvent.press(chip(screen, 'Marathon'));
  await submit(screen, 'a');
  expect(chip(screen, 'Marathon').props.accessibilityState.selected).toBe(false);
  await submit(screen, 'b');

  expect(goalOf('a')).toBe(marathon.id);
  expect(goalOf('b')).toBeNull();
});

it('an empty Return adds nothing and keeps the selection', async () => {
  const { marathon } = seedGoals();
  const screen = await renderHome();
  await openInput(screen);

  await fireEvent.press(chip(screen, 'Marathon'));
  await submit(screen, '   ');
  expect(chip(screen, 'Marathon').props.accessibilityState.selected).toBe(true);
  await submit(screen, 'run 1 mile');

  expect(goalOf('run 1 mile')).toBe(marathon.id);
});

it('tapping the selected chip again deselects it', async () => {
  seedGoals();
  const screen = await renderHome();
  await openInput(screen);

  await fireEvent.press(chip(screen, 'Marathon'));
  await fireEvent.press(chip(screen, 'Marathon'));
  await submit(screen, 'dentist');

  expect(goalOf('dentist')).toBeNull();
});

it('only one chip can be selected', async () => {
  const { flat } = seedGoals();
  const screen = await renderHome();
  await openInput(screen);

  await fireEvent.press(chip(screen, 'Marathon'));
  await fireEvent.press(chip(screen, 'Apartment'));
  await submit(screen, 'view a flat');

  expect(chip(screen, 'Marathon').props.accessibilityState.selected).toBe(false);
  expect(goalOf('view a flat')).toBe(flat.id);
});

it('the selection resets when the input bar closes', async () => {
  seedGoals();
  const screen = await renderHome();
  await openInput(screen);
  await fireEvent.press(chip(screen, 'Marathon'));

  await act(async () => Keyboard.dismiss()); // empty draft: just closes
  await openInput(screen);

  expect(chip(screen, 'Marathon').props.accessibilityState.selected).toBe(false);
});

it('saving a draft on keyboard hide keeps the selected link', async () => {
  const { marathon } = seedGoals();
  const screen = await renderHome();
  await openInput(screen);

  await fireEvent.press(chip(screen, 'Marathon'));
  await fireEvent.changeText(screen.getByPlaceholderText('New task'), 'run 1 mile');
  await act(async () => Keyboard.dismiss());

  expect(goalOf('run 1 mile')).toBe(marathon.id);
});
