import { useRouter } from 'expo-router';
import { Fragment, useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GoalDot } from '@/components/GoalDot';
import { useTheme } from '@/hooks/useTheme';
import { MAX_GOALS } from '@/logic/limits';
import { useAppStore } from '@/store/useAppStore';
import { type Colors, layout } from '@/theme';

/** Spec 3.8 v10 "Settings -> Goals": one row per goal, `Add goal` while there are fewer than 3. */
export default function GoalsScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const router = useRouter();
  const goals = useAppStore((s) => s.goals);
  const todayDay = useAppStore((s) => s.todayDay);
  const year = todayDay ? Number(todayDay.slice(0, 4)) : new Date().getFullYear();

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        {goals.map((goal) => {
          // `since` only once a goal was kept into a later year (spec 3.8).
          const since = goal.sinceYear < year ? `since ${goal.sinceYear}` : '';
          const detail = [goal.why, since].filter(Boolean).join(' · ');
          return (
            <Fragment key={goal.id}>
              <Pressable
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                onPress={() => router.push({ pathname: '/settings/goal', params: { id: goal.id } })}
                accessibilityRole="button"
                accessibilityLabel={goal.name}
              >
                <View style={styles.dotColumn}>
                  <GoalDot color={goal.color} />
                </View>
                <View style={styles.texts}>
                  <Text style={styles.name} numberOfLines={1}>
                    {goal.name}
                  </Text>
                  {detail ? (
                    <Text style={styles.detail} numberOfLines={1}>
                      {detail}
                    </Text>
                  ) : null}
                </View>
                <Text style={styles.chevron}>›</Text>
              </Pressable>
              <View style={styles.divider} />
            </Fragment>
          );
        })}
        {goals.length < MAX_GOALS ? (
          <Pressable
            style={({ pressed }) => [styles.addRow, pressed && styles.pressed]}
            onPress={() => router.push('/settings/goal')}
            accessibilityRole="button"
          >
            <View style={styles.dotColumn}>
              <View style={styles.emptyDot} />
            </View>
            <Text style={styles.addText}>Add goal</Text>
          </Pressable>
        ) : null}
        <Text style={styles.caption}>Up to 3 goals. They show under the date as a quiet reminder of why.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    content: { paddingTop: 16, paddingBottom: 24 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 60,
      paddingVertical: 10,
      paddingHorizontal: layout.screenPadding,
    },
    pressed: { opacity: 0.5 },
    dotColumn: { width: 22 },
    texts: { flex: 1, gap: 2 },
    name: { fontSize: 17, color: colors.text },
    detail: { fontSize: 13, color: colors.muted },
    chevron: { fontSize: 17, color: colors.faint, marginLeft: 8 },
    divider: { height: 1, backgroundColor: colors.border, marginLeft: layout.screenPadding + 22 },
    addRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 52,
      paddingVertical: 10,
      paddingHorizontal: layout.screenPadding,
    },
    emptyDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      borderWidth: 1.5,
      borderStyle: 'dashed',
      borderColor: colors.faint,
    },
    addText: { fontSize: 17, color: colors.muted },
    caption: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.muted,
      paddingHorizontal: layout.screenPadding,
      marginTop: 18,
    },
  });
}
