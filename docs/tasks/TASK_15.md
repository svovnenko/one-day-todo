# Task 15: year goals (spec v10)

Read `docs/TODO_APP_SPEC.md` **section 3.8 in full** (the purpose, every decision, the data rules and the screens), plus 3.4/3.5 (move and catch-up flows) and 10.
Visual reference: the owner's design canvas https://claude.ai/artifact/QNuvsmpUbgahTGUszxmVdR. Use the rows "One shape, sun-faded colors" (board **Faded 4 — Soft dot**), "Year goals" (board **Linking while adding**), and "Managing goals + new year" (4 boards). The owner may need to share it with you. If you can't open it, spec 3.8 is complete on its own.

**The purpose is meaning only. Never add progress counts, bars, stats or history.** Keep `npm run check` green. One commit per section.

---

## 1. Data (high)
- **Migration v2** (`PRAGMA user_version` 1 → 2) in `src/db/database.ts`:
  - `CREATE TABLE goals (id TEXT PRIMARY KEY, name TEXT NOT NULL, why TEXT NOT NULL DEFAULT '', color TEXT NOT NULL, since_year INTEGER NOT NULL, position INTEGER NOT NULL, created_at INTEGER NOT NULL)`
  - `ALTER TABLE tasks ADD COLUMN goal_id TEXT NULL`
- **Unlinking is explicit**, not dependent on `PRAGMA foreign_keys`: removing a goal = one transaction with `UPDATE tasks SET goal_id = NULL WHERE goal_id = ?` and `DELETE FROM goals WHERE id = ?`.
- New `src/db/goalsRepo.ts`: `list()` (by position), `add({name, why, color})`, `update(id, {name, why, color})`, `remove(id)` (with unlinking), `keepForYear(ids, year)`.
  - `keepForYear` keeps the selected goals and removes the others with unlinking. `since_year` is **not** changed: it's the year the goal was first created.
- Settings key `goalsYear` (the last calendar year the goals were committed for). It's set on first run and when goals are added.
- `Task` gains `goalId: string | null`. `tasksRepo.add(day, text, goalId?)`, and `listByDay`/`listBefore` return it.
- Limits in `src/logic/limits.ts`: `MAX_GOALS = 3`, `MAX_GOAL_NAME = 16`, `MAX_GOAL_WHY = 40`. Palette constant: 5 sun-faded colours (spec 3.8).

## 2. Links follow the rules everywhere (high: owner explicitly asked)
- **When a goal is removed** (Done, Let it go, not kept at the new year), its link is cleared from **all** tasks: Today, Tomorrow, pending catch-up tasks, and tasks inside a pending Undo batch. Refresh every store list afterwards, so the dots disappear at once.
- **When a task moves** (`moveTasks`, evening `Move N`; `moveCatchUpToToday`, `Keep N`), `goal_id` moves with it, because it's the same row. **Duplicate-text merge:** if the existing target task has `goal_id = NULL` and the moved one has a link, copy the link to the existing task. If both have links, keep the existing one.
- **Undo** restores a task with its `goal_id`. If that goal no longer exists, the task comes back without a link.
- **Unit tests** for each rule: remove → unlink in Today, Tomorrow, catch-up and the pending batch; move keeps the link; merge copies a link only when the target has none; undo after the goal was removed → no link.

## 3. Main screen (medium)
- **Goals line** (spec 3.8): under the day line, only when at least 1 goal exists. For each goal: a 10pt soft dot in its colour, plus the name (13pt, `colors.muted`), with a 16pt gap between goals. One line only. **Not tappable.** No year shown.
- **Task rows:** a 20pt left column; a linked task shows the 10pt dot vertically centred on its first line, and an unlinked task keeps the column empty, so the text stays aligned. A task's dot reads the goal's colour through `goalId` (via the store), so goal edits update instantly.
- The move sheet and the catch-up sheet show the same dot before each row's text.
- Tapping a task still does nothing. Swipe is unchanged.
- Dark mode: the same colours; check they're legible on black, and lift them slightly in the dark palette only if needed.

## 4. Linking while adding (medium)
- When at least 1 goal exists, `InputBar` shows a chip row above the text field (board "Linking while adding"): a small grey `Why` label, then one chip per goal (soft dot + name).
  - Tap selects a chip (black fill, white text); tap again deselects. Only one can be selected.
  - The selected goal **stays selected for the next tasks** in the same input session (fast entry of several tasks for one goal). It resets when the input bar closes.
- `addTask(view, text, goalId)` stores the link. Without a selection, the task has no link.
- Tasks can't be re-linked later (no task editing, spec 3.2).

## 5. Settings → Goals (medium)
- Settings becomes a small stack inside the modal (for example `app/settings/index.tsx`, `app/settings/goals.tsx`, `app/settings/goal.tsx` with a nested Stack). Keep the existing Settings content and behaviour unchanged.
- **Settings:** the new first section `GOALS`, with one row showing the goals' dots, `Goals`, and `N of 3 ›`.
- **Goals list:** rows with dot, name, why (grey) and `· since <year>` when `since_year` < the current year. Show `Add goal` (dashed empty dot) only while there are fewer than 3. Add the caption.
- **Goal screen:**
  - `Name` with an `n / 16` counter; `Why` (≤ 40); five colour swatches (the selected one has a 2pt ring). A new goal defaults to the first unused colour.
  - Edits save when leaving (back). Empty names aren't allowed: show the field as invalid and don't save.
  - For an existing goal: a black `Done` and a grey `Let it go`, **each with a confirmation alert** (spec wording). After confirming, remove the goal with unlinking, go back to the list, and show **no "set a new goal?" prompt**.
  - Add mode: the same screen with an `Add` button.

## 6. New-year re-commit (medium)
- On rollover (launch, active, the day-end timer): if the calendar year of the logical `todayDay` is greater than `goalsYear`:
  - **no goals** → set `goalsYear` silently;
  - **goals exist** → mark `newYearDue`.
- Reuse the sheet component in a `newYear` mode (rows = goals with dot, name, why and `since`; all unselected; tap toggles ✓). Title `A new year`; subtitle `Keep the goals that still matter.`; buttons `Keep N` (`Keep`, disabled, when nothing is selected) and `Let them go`.
  - `Keep N` → `keepForYear(selected, year)`; the others are removed with unlinking; set `goalsYear`.
  - `Let them go` → remove all goals with unlinking; set `goalsYear`.
  - A backdrop tap only closes it; it shows again on the next open.
- **Reveal order** via `useCarrySheetReveal` (focused + active): catch-up first, then the new year, then the evening sheet.
- Tests: no goals → silent; goals → sheet; keep 1 of 3 → 2 removed and their task links cleared; backdrop → nothing changes.

## 7. Tests (RNTL + unit)
Add a goal → it appears in the header line; add a task with a chip selected → the dot is shown; Done (confirmed) → the dot disappears from that task and from Tomorrow; edit a goal's colour → the dots update; move a linked task in the evening → it keeps its dot in Tomorrow; the 4th goal is impossible (no `Add goal` row).

---

## Done when
- `npm run check` passes locally and in CI. Commit, push.
- `eas update --branch main --message "v10: year goals" --environment production`. Remind the owner to open the new update in Expo Go.

## Re-test for the owner
1. Settings → Goals → add `Marathon` (`for health`) and `Apartment`. The main screen shows `● Marathon ● Apartment` under the date.
2. Tap +, choose the `Marathon` chip, add `run 1 mile` → it has the blue dot. Add `dentist` without a chip → no dot.
3. In the evening, move `run 1 mile` to Tomorrow → it keeps its dot.
4. Settings → Goals → Marathon → `Done` → confirm → the goal is gone from the header, and `run 1 mile` lost its dot (in Today and Tomorrow).
5. Edit Apartment's colour → its dots change everywhere.
6. The new-year sheet can't be tested until January 1st. The tests cover it.
