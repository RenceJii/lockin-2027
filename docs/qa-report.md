# QA report: 2026-12-01

Tested in the built-in browser at 320px, 360px (similar to Huawei nova 9) and 1280px (PC), with two weeks of realistic test data.

## Bugs found and fixed
| # | Problem | Fix |
|---|---------|-----|
| 1 | Phone **Back button** with a sheet open (Settings, workout details, focus picker) would leave the app | Back now closes the sheet; Esc does too on PC |
| 2 | Browser could silently clear saved data when phone storage is low | App asks the browser to keep its data (`navigator.storage.persist`) |
| 3 | "Safe per day" showed centavos (₱509.17) | Rounded **down** to whole pesos (₱509) so it never overshoots |
| 4 | Weight chart squashed flat when goal weight was far away | Chart scales to your weigh-ins; goal line appears once you get close ("Goal 72 kg ↓" until then) |
| 5 | Greeting wrapped to 3 lines on phones; "Back up" button wrapped | Smaller greeting, name highlighted; buttons don't wrap |
| 6 | Completed workouts were crossed out (looked cancelled) | Done workouts show a green ✓, no strike-through |
| 7 | Deleting asked "Are you sure?" every time | Deletes instantly with a 5-second **Undo** |

## UX improvements
- Lock In button moved into the top card (less scrolling on Today).
- First-launch welcome card that leads to goal setup.
- Tap a task's text to check it off (bigger target); checkboxes and priority pills have ≥44px invisible tap areas.
- Overdue tasks have a clear "→ Today" button.
- Weight history shows the last 10 entries.
- Light vibration when you tick something off; active tab highlighted with a pill.
- No double-tap zoom or text-selection flicker on buttons; respects "reduce motion".

## Passed
- 34/34 logic tests (`tests.html`): dates in local time, week boundaries, streaks, money edge cases (period ended, overspent), backup validation.
- No sideways overflow on any screen at 320px.
- Add/complete/move/delete/undo tasks; plan/log/edit workouts; weight log + chart ranges; allowance setup, expenses, period validation; focus timer start → finish → logged.
- Typing `<img onerror=…>` as a task is shown as text, not run.
- Native validation blocks weight < 20 kg and negative expenses.

## Not tested
- On the real Huawei nova 9 (needs hosting first: README step 2).
- Firebase sync (needs your Firebase project: README step 1).
- Vibration only works on real phones.

## Known limit
- An expense dated before any allowance period is counted in the latest period.
