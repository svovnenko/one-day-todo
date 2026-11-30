import { type ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { GoalDot } from '@/components/GoalDot';
import { useTheme } from '@/hooks/useTheme';
import { MAX_TASK_LENGTH } from '@/logic/limits';
import { useAppStore } from '@/store/useAppStore';
import { type Colors, type } from '@/theme';

/** Spec 3.2 v8: the remaining-characters counter only appears once this close to the limit. */
const COUNTER_THRESHOLD = 10;

type Props = {
  /** Return: add this (non-empty) text, linked to the selected goal if any, and keep the keyboard open. */
  onAdd: (text: string, goalId: string | null) => void;
  /** The keyboard hid for any reason (spec 3.3) -- save `text` (with the selected goal) if non-empty, then close the bar. */
  onClose: (text: string, goalId: string | null) => void;
};

/**
 * Spec 3.3/4: docked above the keyboard, 1px top border, Return keeps it
 * open. Starts lowercase; adding is the only use of this bar -- tasks
 * can't be edited (spec 3.2 v4). Owns its own `draft`/keyboardDidHide
 * state so a keystroke only re-renders this component.
 *
 * Spec 3.8 v10: with goals, a `Why` chip row sits above the field. One
 * chip at most, and it resets after every added task (v10.1), so linking
 * is a deliberate tap each time. It also resets when the bar closes (this
 * component mounts fresh per session).
 */
export function InputBar({ onAdd, onClose }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const goals = useAppStore((s) => s.goals);
  const [draft, setDraft] = useState('');
  const [goalId, setGoalId] = useState<string | null>(null);
  // Mirror state without re-rendering -- read by the keyboardDidHide
  // listener so it always has the latest values without resubscribing.
  const draftRef = useRef('');
  const goalIdRef = useRef<string | null>(null);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  // Guards against this bar's own Keyboard.dismiss() (in the parent's
  // onClose) re-triggering this same keyboardDidHide listener -- a plain
  // boolean is enough since each mount only ever has one close to guard.
  const isClosingRef = useRef(false);

  useEffect(() => {
    // Focus once mounted (i.e. once the bar becomes visible).
    const id = setTimeout(() => inputRef.current?.focus(), 0);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    const subscription = Keyboard.addListener('keyboardDidHide', () => {
      if (isClosingRef.current) return;
      isClosingRef.current = true;
      onClose(draftRef.current, goalIdRef.current);
    });
    return () => subscription.remove();
    // Mount-only: the refs are always current, and onClose itself reads
    // live store state rather than relying on anything closed over here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleChangeText(text: string) {
    draftRef.current = text;
    setDraft(text);
  }

  function toggleGoal(id: string) {
    const next = goalIdRef.current === id ? null : id;
    goalIdRef.current = next;
    setGoalId(next);
  }

  function handleSubmit() {
    const text = draftRef.current;
    draftRef.current = '';
    setDraft('');
    if (text.trim().length === 0) return;
    onAdd(text, goalIdRef.current);
    // Spec 3.8 v10.1: every new task starts with no goal selected.
    goalIdRef.current = null;
    setGoalId(null);
  }

  const remaining = MAX_TASK_LENGTH - draft.length;

  return (
    <View>
      {goals.length > 0 ? (
        // "always": a chip tap must never dismiss the keyboard -- that would close the bar.
        <ScrollView
          horizontal
          keyboardShouldPersistTaps="always"
          showsHorizontalScrollIndicator={false}
          style={styles.chipBar}
          contentContainerStyle={styles.chipRow}
        >
          <Text style={styles.whyLabel}>Why</Text>
          {goals.map((goal) => {
            const selected = goal.id === goalId;
            return (
              <Pressable
                key={goal.id}
                onPress={() => toggleGoal(goal.id)}
                accessibilityRole="button"
                accessibilityLabel={goal.name}
                accessibilityState={{ selected }}
                style={[styles.chip, selected && styles.chipSelected]}
              >
                <GoalDot color={goal.color} />
                <Text style={[styles.chipText, selected && styles.chipTextSelected]} numberOfLines={1}>
                  {goal.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
      <View style={styles.bar}>
        <TextInput
          ref={inputRef}
          style={styles.input}
          value={draft}
          onChangeText={handleChangeText}
          placeholder="New task"
          placeholderTextColor={colors.muted}
          returnKeyType="done"
          blurOnSubmit={false}
          onSubmitEditing={handleSubmit}
          maxLength={MAX_TASK_LENGTH}
          autoCapitalize="none"
        />
        {remaining <= COUNTER_THRESHOLD ? <Text style={styles.counter}>{remaining}</Text> : null}
      </View>
    </View>
  );
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
    bar: {
      flexDirection: 'row',
      alignItems: 'center',
      borderTopWidth: 1,
      borderTopColor: colors.border,
      backgroundColor: colors.surface,
      paddingHorizontal: 16,
      paddingVertical: 16,
    },
    input: { flex: 1, fontSize: type.input, color: colors.text, padding: 0 },
    counter: { fontSize: type.counter, color: colors.muted, marginLeft: 8 },
    chipBar: { flexGrow: 0, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface },
    chipRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
    whyLabel: { fontSize: type.counter, color: colors.muted, marginRight: 2 },
    chip: {
      height: 32,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.chipBorder,
    },
    chipSelected: { backgroundColor: colors.text, borderColor: colors.text },
    chipText: { fontSize: 15, color: colors.text },
    chipTextSelected: { color: colors.background },
  });
}
