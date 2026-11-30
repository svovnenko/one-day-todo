import { useEffect, useMemo, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { GoalDot } from '@/components/GoalDot';
import type { Goal } from '@/db/goalsRepo';
import type { Task } from '@/db/tasksRepo';
import { useTheme } from '@/hooks/useTheme';
import { useAppStore } from '@/store/useAppStore';
import { buildCarryOverCandidates } from '@/logic/carryOver';
import { freeSlots } from '@/logic/limits';
import { type Colors, layout } from '@/theme';

type Props = {
  /**
   * 'evening' (default) moves today's leftovers to Tomorrow; 'catchUp'
   * (spec 3.5 v9) moves past-day leftovers to Today; 'newYear' (spec 3.8
   * v10) re-commits last year's goals.
   */
  mode?: 'evening' | 'catchUp' | 'newYear';
  visible: boolean;
  /** evening / catchUp: the task rows. */
  tasks?: Task[];
  /** evening / catchUp: the list the selection moves INTO (Tomorrow / Today) -- sets N and the duplicate rule. */
  targetTasks?: Task[];
  /** newYear: the goal rows. */
  goals?: Goal[];
  /** `Move N` / `Keep N`. */
  onMove: (checkedIds: string[]) => void;
  /** `Let them go`; in evening mode the backdrop tap does this too. */
  onSkip: () => void;
  /** catchUp / newYear: the backdrop tap closes the sheet and changes nothing; it returns on the next open. */
  onDismiss?: () => void;
};

const COPY = {
  evening: { title: 'Move unfinished to tomorrow?', choose: 'Choose what to move', primary: 'Move' },
  catchUp: { title: 'Left from last time', choose: 'Choose what to keep', primary: 'Keep' },
  newYear: { title: 'A new year', choose: 'Keep the goals that still matter.', primary: 'Keep' },
} as const;

/** One selectable line, whether it stands for a task or (new year) a goal. */
type Row = {
  id: string;
  title: string;
  carryCount: number;
  /** A second, smaller line: a goal's why and `since`. */
  detail: string;
  dotColor: string | null;
  blocked: boolean;
  /** Merges into a same-text target task instead of taking a slot (spec 3.4 v5). */
  deduplicates: boolean;
};

const NO_TASKS: Task[] = [];
const NO_GOALS: Goal[] = [];

const SLIDE_DURATION_MS = 220;
const SHEET_OFFSCREEN_OFFSET = 320;
/** Spec 3.4 v8.1: the sheet scrolls only once its content would exceed this much of the screen. */
const SHEET_HEIGHT_FRACTION = 0.85;
const LIST_FADE_HEIGHT = 24;

/**
 * Spec 3.4/4 v7: bottom sheet, rounded top, plain text rows (no
 * checkboxes); full-width `Move N` + grey `Let them go`. The catch-up mode
 * (spec 3.5 v9) is the same sheet with different copy, a different target
 * list, and a backdrop tap that only closes.
 *
 * Not a React Native <Modal> -- presenting one while another native
 * transition is in flight (Settings dismissing, an AppState change)
 * could leave an invisible layer swallowing touches on iOS. This is a
 * plain absolutely positioned View, rendered last so it stacks on top.
 */
export function CarryOverSheet({
  mode = 'evening',
  visible,
  tasks = NO_TASKS,
  targetTasks = NO_TASKS,
  goals = NO_GOALS,
  onMove,
  onSkip,
  onDismiss,
}: Props) {
  const { colors } = useTheme();
  const allGoals = useAppStore((s) => s.goals);
  const todayDay = useAppStore((s) => s.todayDay);
  const showGoalColumn = mode === 'newYear' || allGoals.length > 0;
  const goalColorById = useMemo(() => new Map(allGoals.map((g) => [g.id, g.color])), [allGoals]);
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { height: windowHeight } = useWindowDimensions();
  // Spec v8.1: points, not a percentage -- a percentage can't resolve
  // against this sheet's own parent (an Animated.View sized BY this sheet).
  const sheetMaxHeight = Math.round(windowHeight * SHEET_HEIGHT_FRACTION);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  // One-time value (only ever mutated via setValue/timing) -- safe to read during render, unlike a ref.
  const [translateY] = useState(() => new Animated.Value(SHEET_OFFSCREEN_OFFSET));
  // Tracks the previous `visible` to detect the hidden -> visible transition below.
  const [wasVisible, setWasVisible] = useState(visible);
  // Drives the scroll indicator's bottom fade below.
  const [listHeight, setListHeight] = useState(0);
  const [listContentHeight, setListContentHeight] = useState(0);
  const isListScrollable = listContentHeight > listHeight + 1;

  const copy = COPY[mode];
  const year = todayDay ? Number(todayDay.slice(0, 4)) : new Date().getFullYear();
  const rows: Row[] =
    mode === 'newYear'
      ? goals.map((goal) => ({
          id: goal.id,
          title: goal.name,
          carryCount: 0,
          detail: [goal.why, goal.sinceYear < year ? `since ${goal.sinceYear}` : ''].filter(Boolean).join(' · '),
          dotColor: goal.color,
          blocked: false,
          deduplicates: false,
        }))
      : buildCarryOverCandidates(tasks, targetTasks).map(({ task, blocked, deduplicates }) => ({
          id: task.id,
          title: task.text,
          carryCount: task.carryCount,
          detail: '',
          dotColor: task.goalId === null ? null : (goalColorById.get(task.goalId) ?? null),
          blocked,
          deduplicates,
        }));
  // Goals don't land in a list, so the new-year sheet has no slot limit.
  const free = mode === 'newYear' ? Infinity : freeSlots(targetTasks.length);
  // Spec 3.5 v9: with Today full the catch-up sheet is just "Today is full" -- even a
  // duplicate (which would merge for free) isn't selectable; only `Let them go` works.
  const nothingSelectable = mode === 'catchUp' && free === 0;

  // Resets to all-unselected the moment the sheet becomes visible --
  // during render, not an effect, so there's no stale-then-corrected
  // flash (spec 3.4 v6: moving a task must be a conscious choice).
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setChecked({});
  }

  // A real side effect (imperative Animated.timing kickoff), so it stays
  // in an effect rather than the render-time adjustment above.
  useEffect(() => {
    if (visible) {
      translateY.setValue(SHEET_OFFSCREEN_OFFSET);
      Animated.timing(translateY, {
        toValue: 0,
        duration: SLIDE_DURATION_MS,
        useNativeDriver: true,
      }).start();
    }
  }, [visible, translateY]);

  if (!visible) return null;

  // How many of the target list's free slots the selection would consume -- a
  // deduplicating task merges instead of taking a new slot (spec 3.4 v5).
  const usedSlots = rows.filter((r) => checked[r.id] && !r.blocked && !r.deduplicates).length;

  function toggle(row: Row) {
    if (row.blocked) return;
    setChecked((prev) => {
      const willSelect = !prev[row.id];
      if (willSelect && !row.deduplicates) {
        const currentlyUsed = rows.filter((r) => prev[r.id] && !r.blocked && !r.deduplicates).length;
        if (currentlyUsed >= free) return prev; // no free slots left -- can't select another
      }
      return { ...prev, [row.id]: willSelect };
    });
  }

  const selectedIds = rows.filter((r) => checked[r.id]).map((r) => r.id);

  function handleMove() {
    onMove(selectedIds);
  }

  const movableCount = rows.filter((r) => !r.blocked).length;
  const subtitle = nothingSelectable ? 'Today is full' : free < movableCount ? `Choose up to ${free}` : copy.choose;
  const moveLabel = selectedIds.length > 0 ? `${copy.primary} ${selectedIds.length}` : copy.primary;
  const moveDisabled = selectedIds.length === 0;

  return (
    <View style={styles.backdrop} pointerEvents="box-none">
      <Pressable
        testID="carry-sheet-backdrop"
        style={StyleSheet.absoluteFill}
        onPress={mode === 'evening' ? onSkip : onDismiss}
      />
      <Animated.View style={{ transform: [{ translateY }] }}>
        <SafeAreaView edges={['bottom']} style={[styles.sheet, { maxHeight: sheetMaxHeight }]}>
          <Text style={styles.title}>{copy.title}</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>
          <View style={styles.listWrap}>
            <ScrollView
              style={styles.list}
              bounces={false}
              showsVerticalScrollIndicator
              onLayout={(event) => setListHeight(event.nativeEvent.layout.height)}
              onContentSizeChange={(_width, height) => setListContentHeight(height)}
            >
              {rows.map((row) => {
                const isSelected = !!checked[row.id];
                const slotsFull = !row.blocked && !row.deduplicates && !isSelected && usedSlots >= free;
                const disabled = row.blocked || slotsFull || nothingSelectable;
                const textStyle = isSelected
                  ? styles.rowTextSelected
                  : disabled
                    ? styles.rowTextFaded
                    : styles.rowTextUnselected;
                return (
                  <Pressable
                    key={row.id}
                    style={styles.row}
                    onPress={() => toggle(row)}
                    disabled={disabled}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isSelected, disabled }}
                  >
                    <View style={styles.rowMain}>
                      {showGoalColumn ? (
                        <View style={styles.goalColumn}>
                          {row.dotColor ? <GoalDot color={row.dotColor} testID={`sheet-goal-dot-${row.id}`} /> : null}
                        </View>
                      ) : null}
                      <View style={styles.rowTexts}>
                        <Text style={[styles.rowText, textStyle]}>
                          {row.title}
                          {row.carryCount >= 1 ? <Text style={styles.counter}>{'  ×' + row.carryCount}</Text> : null}
                        </Text>
                        {row.detail ? <Text style={styles.rowDetail}>{row.detail}</Text> : null}
                      </View>
                    </View>
                    {isSelected ? (
                      <Text style={styles.checkmark}>✓</Text>
                    ) : row.blocked ? (
                      <Text style={styles.blockedNote}>can&rsquo;t move again</Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
            {isListScrollable ? (
              <View style={styles.listFade} pointerEvents="none">
                <Svg width="100%" height={LIST_FADE_HEIGHT}>
                  <Defs>
                    <LinearGradient id="carryOverListFade" x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor={colors.surface} stopOpacity={0} />
                      <Stop offset="1" stopColor={colors.surface} stopOpacity={1} />
                    </LinearGradient>
                  </Defs>
                  <Rect x="0" y="0" width="100%" height={LIST_FADE_HEIGHT} fill="url(#carryOverListFade)" />
                </Svg>
              </View>
            ) : null}
          </View>
          <Pressable
            style={[styles.moveButton, moveDisabled && styles.moveButtonDisabled]}
            onPress={handleMove}
            disabled={moveDisabled}
          >
            <Text style={[styles.moveButtonText, moveDisabled && styles.moveButtonTextDisabled]}>{moveLabel}</Text>
          </Pressable>
          <Pressable style={styles.skipButton} onPress={onSkip}>
            <Text style={styles.skipButtonText}>Let them go</Text>
          </Pressable>
        </SafeAreaView>
      </Animated.View>
    </View>
  );
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
    backdrop: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      justifyContent: 'flex-end',
      backgroundColor: colors.backdrop,
    },
    // maxHeight is applied at render time -- see sheetMaxHeight above.
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: 16,
      borderTopRightRadius: 16,
      paddingTop: 20,
      paddingHorizontal: layout.screenPadding,
    },
    title: { fontSize: 17, fontWeight: '600', color: colors.text, marginBottom: 4 },
    subtitle: { fontSize: 13, color: colors.muted, marginBottom: 12 },
    listWrap: { position: 'relative' },
    // flexShrink: 1 (RN's default is 0) is what lets this list give up
    // height to the sheet's cap once the fixed-size rows around it have claimed theirs.
    list: { flexGrow: 0, flexShrink: 1 },
    listFade: { position: 'absolute', left: 0, right: 0, bottom: 0 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: layout.rowHeight,
      paddingVertical: 6,
      gap: 12,
    },
    // The dot column + text, as one block the row centres: a single line
    // stays centred, and a wrapped row keeps the dot on its first line (spec 3.8).
    rowMain: { flex: 1, flexDirection: 'row', alignItems: 'flex-start' },
    goalColumn: { width: 20, height: 22, justifyContent: 'center' },
    // Wraps instead of truncating (spec v8) -- minHeight (38) + this
    // paddingVertical keeps a single-line row the same height as before.
    rowTexts: { flex: 1 },
    rowText: { fontSize: 17, lineHeight: 22 },
    rowDetail: { fontSize: 13, lineHeight: 18, color: colors.muted },
    rowTextSelected: { color: colors.text },
    rowTextUnselected: { color: colors.muted },
    rowTextFaded: { color: colors.faint },
    checkmark: { color: colors.text, fontSize: 17, fontWeight: '600' },
    blockedNote: { fontSize: 13, color: colors.faint },
    counter: { fontSize: 13, color: colors.faint },
    moveButton: {
      backgroundColor: colors.text,
      borderRadius: 12,
      paddingVertical: 14,
      alignItems: 'center',
      marginTop: 16,
    },
    // Spec v8.1: a dedicated token, not `faint` -- a dimmer version of
    // the active color looked nearly enabled, especially in dark mode.
    moveButtonDisabled: { backgroundColor: colors.disabledBackground },
    moveButtonText: { color: colors.background, fontSize: 17, fontWeight: '600' },
    moveButtonTextDisabled: { color: colors.muted },
    skipButton: { alignItems: 'center', paddingVertical: 16 },
    skipButtonText: { color: colors.muted, fontSize: 15 },
  });
}
