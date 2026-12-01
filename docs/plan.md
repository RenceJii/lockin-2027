# Lock In 2027 — Implementation Plan

**Goal:** Installable, offline-capable web app (phone + PC) for tasks, workouts, weight and allowance, synced with Firebase.
**Architecture:** Static files, no build step. Pure logic in `js/logic.js` (tested in the browser via `tests.html`), storage in `js/store.js` (local-only or Firebase/Firestore with offline cache), UI in `js/app.js`. Service worker caches the app shell and Firebase SDK for offline.
**Tech:** HTML/CSS/vanilla JS ES modules, Firebase JS SDK 10 (CDN), Firestore persistent cache.
**Spec:** `docs/design.md`

## Global constraints
- No frameworks, no build tools (machine has no Node/Python).
- Works with no Firebase config (local-only mode).
- Big touch targets, dark UI, ₱ default currency, kg.

## Review focus
1. Offline start with a signed-in user → app loads from cache and data is visible.
2. Allowance period with 0 days left or overspent → safe-to-spend shows 0, never negative/NaN.
3. Week boundaries (Mon–Sun) and dates in local time, not UTC (Philippines is UTC+8).
4. Restore from a bad/foreign file → clear error, no data wiped.
5. First sign-in with existing local data → uploaded once, not duplicated.

## Tasks
1. **logic.js + tests.html** — `todayStr()`, `addDays()`, `weekStart()`, `sortTasks()`, `overdueTasks()`, `streak()`, `weekWorkoutStats()`, `movingAvg()`, `periodSummary()`, `countdown2027()`; browser test page asserting each incl. review-focus 2 and 3.
2. **store.js** — `createStore(onChange)` with `put(item)`, `remove(id)`, `all(kind)`, `getSettings()`, `saveSettings()`, `signIn/signUp/signOut`, `mode`; local backend (localStorage) and Firebase backend (onSnapshot on `users/{uid}/items`), migration of local data on first sign-in (focus 5).
3. **UI** — `index.html`, `styles.css`, `app.js`: Today, Tasks, Workouts, Weight (SVG chart), Money, Settings (account, goals, backup/restore with validation — focus 4), Lock In timer.
4. **Offline/install** — `manifest.webmanifest`, `sw.js` (cache-first shell + gstatic SDK), PNG icons.
5. **Verify** — serve locally, run tests.html, click through all tabs at 375px.
6. **Guide** — `README.md`: Firebase setup, `firestore.rules`, GitHub Pages deploy, install on Huawei + PC.
