import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { GoalDot } from '@/components/GoalDot';
import { GearIcon } from '@/components/icons/GearIcon';
import { useTheme } from '@/hooks/useTheme';
import { useAppStore, type Mode, type View as SelectedView } from '@/store/useAppStore';
import { type Colors, type } from '@/theme';

type Props = {
  todayLabel: string;
  tomorrowLabel: string;
  selectedView: SelectedView;
  /** Tomorrow is locked (and its label hidden) in day mode -- spec 3.1/4. */
  mode: Mode;
  onSelectView: (view: SelectedView) => void;
  onPressSettings: () => void;
};

/** Spec 4: "Today · Tue 29 Sep" / "Tomorrow · Wed 30 Sep", selected label black + medium. */
export function Header({ todayLabel, tomorrowLabel, selectedView, mode, onSelectView, onPressSettings }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const goals = useAppStore((s) => s.goals);
  return (
    <View style={styles.header} testID="header">
      <View style={styles.row}>
        <View style={styles.labels}>
          <Pressable onPress={() => onSelectView('today')} hitSlop={8}>
            <Text style={[styles.label, selectedView === 'today' && styles.labelActive]}>Today · {todayLabel}</Text>
          </Pressable>
          {mode === 'planning' ? (
            <Pressable onPress={() => onSelectView('tomorrow')} hitSlop={8}>
              <Text style={[styles.label, selectedView === 'tomorrow' && styles.labelActive]}>
                Tomorrow · {tomorrowLabel}
              </Text>
            </Pressable>
          ) : null}
        </View>
        <Pressable style={styles.settingsButton} onPress={onPressSettings} accessibilityLabel="Settings">
          <GearIcon size={20} color={colors.muted} />
        </Pressable>
      </View>
      {/* Spec 3.8 v10: display-only (never tappable, so it never opens anything by accident); no year. */}
      {goals.length > 0 ? (
        <View style={styles.goalsLine} testID="goals-line">
          {goals.map((goal) => (
            <View key={goal.id} style={styles.goal}>
              <GoalDot color={goal.color} />
              <Text style={styles.goalName} numberOfLines={1}>
                {goal.name}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
    // A solid block above the list (TASK_16 #4): the day line and the goals
    // line sit in normal flow on the screen background, and zIndex keeps the
    // header above the list, so no task ever shows through it.
    header: { paddingHorizontal: 16, paddingTop: 8, backgroundColor: colors.background, zIndex: 1 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    // One line only: with three long names on a narrow screen, each name
    // gives way (ellipsis) rather than wrapping the line.
    goalsLine: { flexDirection: 'row', alignItems: 'center', gap: 16 },
    goal: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1, minWidth: 0 },
    goalName: { flexShrink: 1, fontSize: type.counter, lineHeight: 18, color: colors.muted },
    labels: { flexDirection: 'row', gap: 16 },
    label: { fontSize: type.header, color: colors.muted },
    labelActive: { color: colors.text, fontWeight: '500' },
    // 44x44 hit area (Apple's min tap target); offsets against the row's
    // own padding so the icon lines up where the old inline glyph sat.
    settingsButton: {
      width: 44,
      height: 44,
      marginRight: -12,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
}
