import { Stack } from 'expo-router';

import { useTheme } from '@/hooks/useTheme';

/**
 * Spec 3.8 v10: Settings is a small stack inside the modal -- Settings ->
 * Goals -> Goal. Native headers give the back buttons their labels
 * ("‹ Settings", "‹ Goals") from the previous screen's title.
 */
export default function SettingsLayout() {
  const { colors } = useTheme();
  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.text,
        headerTitleStyle: { color: colors.text },
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="index" options={{ title: 'Settings', headerShown: false }} />
      <Stack.Screen name="goals" options={{ title: 'Goals' }} />
      <Stack.Screen name="goal" options={{ title: 'Goal' }} />
    </Stack>
  );
}
