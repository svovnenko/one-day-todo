# Task 16: goal fixes after the first device test (spec v10.1)

Read `docs/TODO_APP_SPEC.md` section 3.8 (two new bullets under **Linking**). Keep `npm run check` green. One commit per item.

## 1. The goal chip must reset after every added task (owner decision, high)
**Observed:** after selecting a goal chip and adding a task, the chip stays selected for the next task, so the owner has to turn it off.
**Expected (spec 3.8, v10.1):** each new task starts with **no goal selected**. After `Return` adds a task (and the input stays open), clear the selection. This **replaces** TASK_15's "stays selected for the next tasks" rule; remove that behaviour and update its tests.
- Test: select a chip, add `a` (linked), then add `b` without tapping → `b` has no link.

## 2. The goal name and why start in lowercase (low)
`autoCapitalize="none"` on both the `Name` and `Why` inputs in the goal screen, like the task input. The text is saved as typed.

## 3. BUG: the goal screen opens with the wrong colour selected (high, risk of losing data)
**Observed (owner's screenshots):** the goal `Ololo` is **sage green** on the main screen (header dot, task dots, chip), but its edit screen shows **dusty blue** (the first swatch) as selected.
- So the edit screen probably doesn't load the saved colour and falls back to the default/first-unused colour. Because **edits save when leaving the screen**, just opening and closing a goal may **overwrite its colour** with blue.
- Fix: initialise every field (name, why, **colour**) from the stored goal, and only write fields the user actually changed (or compare before saving).
- Test: create a goal with sage, open its screen → sage is selected; go back → it's still sage everywhere.
- Also check the add flow: the default is the first colour **no other goal uses**.

## 4. BUG: list content shows through under the goals line (medium)
**Observed:** with the keyboard open and a long list, the list scrolled up, and the first row (`ggg`) was drawn **behind** the header's goals line (`● Ololo`). The two overlap, and part of the task's dot and text sits under the goal text.
**Expected:** the header (day line + goals line) is a solid block with the screen background; the list starts **below** it and is clipped there, so tasks never scroll under the goals line.
- Check the layout from TASK_15 item 3: the goals line must be part of the header in normal flow (not absolutely positioned or overlapping the list container), and the list container must have `overflow: hidden` or its own bounds below the header.
- Check with the keyboard open, with auto-scroll after adding, in light and dark mode, and with 0 goals (no goals line, so no extra gap).

## Done when
- `npm run check` passes locally and in CI. Commit, push.
- `eas update --branch main --message "v10.1: goal fixes" --environment production`. Remind the owner to open the new update in Expo Go.

## Re-test for the owner
1. Tap +, select `Ololo`, add a task, then type the next one → no chip is selected now.
2. Add a goal → the name starts in lowercase.
3. Open `Ololo` (sage) → sage is selected; go back → it's still sage everywhere.
4. With a full list and the keyboard open, add tasks → nothing slides under the `● Ololo` line.
