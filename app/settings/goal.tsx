import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Goal, GoalInput } from '@/db/goalsRepo';
import { useTheme } from '@/hooks/useTheme';
import { MAX_GOAL_NAME, MAX_GOAL_WHY } from '@/logic/limits';
import { useAppStore } from '@/store/useAppStore';
import { type Colors, goalColors, layout } from '@/theme';

/** Spec 3.8: a new goal defaults to the first colour no other goal uses. */
function firstUnusedColor(goals: Goal[]): string {
  const used = new Set(goals.map((g) => g.color));
  return (goalColors.find((c) => !used.has(c.hex)) ?? goalColors[0]).hex;
}

/**
 * Spec 3.8 v10 goal screen. Edit (with an `id` param): changes save when
 * leaving, and Done / Let it go remove the goal after a confirmation, with
 * no "set a new goal?" prompt. Add (no `id`): the same fields and an Add
 * button. An empty name is shown as invalid and never saved.
 */
export default function GoalScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const goals = useAppStore((s) => s.goals);
  const todayDay = useAppStore((s) => s.todayDay);
  const addGoal = useAppStore((s) => s.addGoal);
  const removeGoal = useAppStore((s) => s.removeGoal);
  const goal = id ? goals.find((g) => g.id === id) : undefined;
  const isEdit = id !== undefined;
  const year = todayDay ? Number(todayDay.slice(0, 4)) : new Date().getFullYear();

  // Only the fields the user changed (TASK_16 #3). Every other field shows
  // the stored goal as it is NOW, never a copy taken at mount -- a copy taken
  // before the goal was available showed add-mode defaults (the first unused
  // colour), which saving on leave could then write over the real colour.
  const [edits, setEdits] = useState<Partial<GoalInput>>({});
  const [touched, setTouched] = useState(false);
  const [editsFor, setEditsFor] = useState(id);
  if (editsFor !== id) {
    // A different goal in the same screen instance: start from its stored values.
    setEditsFor(id);
    setEdits({});
    setTouched(false);
  }
  // Add mode only: spec 3.8, the first colour no other goal uses.
  const [addColor] = useState(() => firstUnusedColor(goals));
  const name = edits.name ?? goal?.name ?? '';
  const why = edits.why ?? goal?.why ?? '';
  const color = edits.color ?? goal?.color ?? addColor;
  const nameInvalid = touched && name.trim() === '';

  // What the save-on-leave cleanup reads: the edits, plus a flag Done /
  // Let it go set so leaving afterwards doesn't write the goal back.
  const pendingRef = useRef<{ edits: Partial<GoalInput>; removed: boolean }>({ edits: {}, removed: false });
  useEffect(() => {
    pendingRef.current.edits = edits;
  }, [edits]);

  // Edits save when the screen goes away -- back, swipe back, or dismissing
  // the whole modal all unmount it. Only changed fields are written; the
  // rest come from the stored goal.
  useEffect(() => {
    if (!isEdit || id === undefined) return;
    const pending = pendingRef.current; // the same object for the screen's whole life
    return () => {
      if (pending.removed) return;
      const saved = useAppStore.getState().goals.find((g) => g.id === id);
      if (!saved) return;
      const next = {
        name: pending.edits.name ?? saved.name,
        why: pending.edits.why ?? saved.why,
        color: pending.edits.color ?? saved.color,
      };
      if (next.name.trim() === '') return; // an empty name is never saved
      if (next.name === saved.name && next.why === saved.why && next.color === saved.color) return;
      useAppStore.getState().updateGoal(id, next);
    };
  }, [isEdit, id]);

  if (isEdit && !goal) return <SafeAreaView style={styles.screen} />;

  function handleAdd() {
    setTouched(true);
    if (addGoal({ name, why, color })) router.back();
  }

  function confirmRemove(kind: 'done' | 'letGo') {
    if (!goal) return;
    const label = name.trim() || goal.name;
    const title = kind === 'done' ? `Mark "${label}" as done?` : `Let "${label}" go?`;
    const action = kind === 'done' ? 'Done' : 'Let it go';
    Alert.alert(title, undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: action,
        style: kind === 'done' ? 'default' : 'destructive',
        onPress: () => {
          pendingRef.current.removed = true;
          removeGoal(goal.id);
          router.back();
        },
      },
    ]);
  }

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.field}>
          <Text style={styles.label}>Name</Text>
          <View style={[styles.inputRow, nameInvalid && styles.inputRowInvalid]}>
            <TextInput
              accessibilityLabel="Name"
              autoCapitalize="none"
              style={styles.nameInput}
              value={name}
              onChangeText={(text) => {
                setEdits((prev) => ({ ...prev, name: text }));
                setTouched(true);
              }}
              maxLength={MAX_GOAL_NAME}
              autoFocus={!isEdit}
              returnKeyType="next"
            />
            <Text style={[styles.counter, nameInvalid && styles.counterInvalid]}>
              {name.length} / {MAX_GOAL_NAME}
            </Text>
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Why</Text>
          <View style={styles.inputRow}>
            <TextInput
              accessibilityLabel="Why"
              autoCapitalize="none"
              style={styles.whyInput}
              value={why}
              onChangeText={(text) => setEdits((prev) => ({ ...prev, why: text }))}
              maxLength={MAX_GOAL_WHY}
              placeholder="optional"
              placeholderTextColor={colors.faint}
            />
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Colour</Text>
          <View style={styles.swatches}>
            {goalColors.map((c) => {
              const selected = c.hex === color;
              return (
                <Pressable
                  key={c.hex}
                  onPress={() => setEdits((prev) => ({ ...prev, color: c.hex }))}
                  accessibilityRole="button"
                  accessibilityLabel={c.name}
                  accessibilityState={{ selected }}
                  style={[styles.swatch, selected && styles.swatchSelected]}
                >
                  <View style={[styles.swatchFill, { backgroundColor: c.hex }]} />
                </Pressable>
              );
            })}
          </View>
        </View>

        {goal && goal.sinceYear < year ? <Text style={styles.since}>Since {goal.sinceYear}</Text> : null}
      </ScrollView>

      <View style={styles.actions}>
        {isEdit ? (
          <>
            <Pressable style={styles.primary} onPress={() => confirmRemove('done')} accessibilityRole="button">
              <Text style={styles.primaryText}>Done</Text>
            </Pressable>
            <Pressable style={styles.secondary} onPress={() => confirmRemove('letGo')} accessibilityRole="button">
              <Text style={styles.secondaryText}>Let it go</Text>
            </Pressable>
          </>
        ) : (
          <Pressable style={styles.primary} onPress={handleAdd} accessibilityRole="button">
            <Text style={styles.primaryText}>Add</Text>
          </Pressable>
        )}
      </View>
    </SafeAreaView>
  );
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    content: { paddingHorizontal: layout.screenPadding, paddingTop: 20, gap: 22 },
    field: { gap: 6 },
    label: { fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.3, color: colors.muted },
    inputRow: {
      flexDirection: 'row',
      alignItems: 'center',
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      paddingBottom: 8,
    },
    inputRowInvalid: { borderBottomColor: colors.danger },
    nameInput: { flex: 1, fontSize: 20, color: colors.text, padding: 0 },
    whyInput: { flex: 1, fontSize: 17, color: colors.text, padding: 0 },
    counter: { fontSize: 13, color: colors.faint, marginLeft: 8 },
    counterInvalid: { color: colors.danger },
    swatches: { flexDirection: 'row', gap: 14, paddingTop: 4 },
    swatch: {
      width: 34,
      height: 34,
      borderRadius: 17,
      borderWidth: 2,
      borderColor: 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
    },
    swatchSelected: { borderColor: colors.text },
    swatchFill: { width: 24, height: 24, borderRadius: 12 },
    since: { fontSize: 13, color: colors.muted },
    actions: { paddingHorizontal: layout.screenPadding, paddingBottom: 16, gap: 6 },
    primary: {
      height: 52,
      borderRadius: 14,
      backgroundColor: colors.text,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryText: { fontSize: 17, fontWeight: '600', color: colors.background },
    secondary: { height: 44, alignItems: 'center', justifyContent: 'center' },
    secondaryText: { fontSize: 17, color: colors.muted },
  });
}
