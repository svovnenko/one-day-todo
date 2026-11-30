# Task UPGRADE-58: move the project to Expo SDK 58 (urgent: the app can't open)

## Why
Expo Go on the owner's iPhone updated itself to **SDK 58.0.0**. Opening the project now shows "Project is incompatible with this version of Expo Go" (the installed Expo Go is for SDK 58; the project uses SDK 57). iOS can't install an older Expo Go, so **the only fix is upgrading the project.** This was the known risk in spec section 2.

This also affects publishing. `runtimeVersion` uses the `sdkVersion` policy, so every update published so far is for `exposdk:57.0.0`, and Expo Go 58 won't load any of them. After the upgrade, the next `eas update` publishes for `exposdk:58.0.0`.

## Do
1. Start from a clean, pushed `main` (TASK_15 is committed). Create a branch `upgrade-sdk-58`.
2. Read the **Expo SDK 58 changelog / upgrade guide** (expo.dev changelog) and note any breaking changes that touch our dependencies: `expo-router`, `expo-sqlite`, `expo-notifications`, `expo-splash-screen`, `expo-haptics`, `expo-updates`, `react-native-reanimated` / `react-native-worklets`, `react-native-gesture-handler` (`ReanimatedSwipeable`), `react-native-svg`, `@react-native-community/datetimepicker`, React / React Native versions, and Jest/`jest-expo`.
3. Upgrade:
   ```bash
   npx expo install expo@^58.0.0 -- --legacy-peer-deps
   ```
   ```bash
   npx expo install --fix
   ```
   Drop the `-- --legacy-peer-deps` part if it isn't needed. Then run `npx expo-doctor` until it reports 0 issues.
4. Fix the breaking changes from step 2 **without changing app behaviour**. Pay particular attention to:
   - **SQLite:** the existing database and its data must still open; schema v2 migrations unchanged.
   - Notification scheduling (the daily trigger), splash hide, the swipe-to-complete gesture, Undo ring animation, the in-screen sheets, Settings' nested stack (TASK_15), and keyboard and input-bar behaviour.
5. `npm run check` must pass (typecheck, lint, all tests). Update mocks or test setup if `jest-expo` changed.
6. Run `npx expo start` and ask the owner to smoke-test in Expo Go 58 (list below) **before** merging.
7. Merge to `main`, push, and confirm CI is green.
8. Publish: `eas update --branch main --message "SDK 58 upgrade (+ v10 year goals)" --environment production`. Check that the runtime shown is `exposdk:58.0.0`.

## Data note for the owner (put it in your final message)
The app's data lives in Expo Go's storage for this project. The upgrade doesn't touch it, so tasks, settings and goals should still be there once the project opens. **If they aren't**, say so, and don't try to "fix" it by recreating the database.

## Smoke test for the owner (Expo Go 58)
1. The app opens; your existing tasks are there.
2. Add a task, swipe it, tap Undo, and swipe again and wait → it's gone.
3. Settings opens; Goals works (this is also the first time you'll see the TASK_15 goals feature).
4. Planning time / the move sheet and the reminder still work (set the planning time a few minutes ahead).
5. Dark mode still switches.

## Afterwards
Add a line to spec section 2 (Known limitations): "Expo Go forces SDK upgrades: when Expo Go updates to a new SDK, run an upgrade task like UPGRADE-58 before the app can open again. A store/dev build would remove this dependency."
