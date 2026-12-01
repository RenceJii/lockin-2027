# Lock In 2027 — Design

## Why
A personal phone app to get organized for 2027: lose weight, manage time, and control college allowance spending. The real enemy is doomscrolling, so the app must be **faster to open and use than a social feed** — one tap to open, a few taps to log anything.

## Goals
- Daily **to-do list with priorities**, kept **separate** from the day's **workouts**.
- Workouts limited to 3 types: **Running, Pickleball, Gym (strength)**.
- **Weight** log with a trend toward a goal weight.
- **Allowance** tracker: how much is left and how much is safe to spend per day.
- Everything aimed at 2027: goals, streaks, progress.

## Non-goals
- No accounts, cloud sync, social features, or ads.
- No calorie/food tracking (could come later).

## Anti-goals (failure even if it "works")
- Slow or fiddly logging → it loses to TikTok.
- Losing data.
- Clutter that becomes its own kind of scrolling.

## Constraints
- Phone: Huawei nova 9 (no Google services). Install via Huawei Browser "Add to home screen", or Edge/Firefox from AppGallery for full-screen.
- **Also used on PC** (installed from Edge/Chrome) to check progress.
- Must work offline on both devices.

## Sync (decided: Firebase)
- Firebase Auth (email + password, one account) and Cloud Firestore, via the web SDK — no Google services needed on the phone.
- Firestore offline cache (IndexedDB): everything works offline; changes sync automatically when back online; live updates between devices.
- Data: `users/{uid}/items/{id}` (kind = task | workout | weight | expense | period) and `users/{uid}/meta/settings`. Security rules: only the signed-in owner can read/write their data.
- Before Firebase is set up (or if never), the app runs in **local-only mode** (this device's storage). On first sign-in, local data is uploaded to the account.
- Backup/restore file still available as a safety net.

## Approaches
- **A. Installable web app (PWA)** — chosen. One codebase, home-screen icon, offline, works on Huawei. Needs free hosting (GitHub Pages).
- B. Native Android APK — heavier build, Android only, rebuild for every change.
- C. claude.ai-hosted page — needs sign-in, no offline, feels like a webpage.

## The app (5 tabs, bottom navigation)

**1. Today (home)**
- Date, days left in 2027 (or days until 2027 if before), and your personal "why" line.
- **Lock In** button: a focus timer (25 / 50 min) for when you feel the scroll urge; counts focus sessions per day.
- Snapshot cards: top 3 unfinished tasks, today's workouts, latest weight vs goal, money left + safe-to-spend today.
- Streak: consecutive days where you finished at least one task or workout.

**2. Tasks**
- Add task: title, priority (**Must / Should / Could**), date (default today).
- Sorted by priority; tap to complete; swipe-free delete button.
- Unfinished tasks from past days show in an "Overdue" group with one tap "Move to today".
- Day picker to plan tomorrow.

**3. Workouts**
- Separate from tasks. Plan a workout for a day: type (Running / Pickleball / Gym), planned minutes, note.
- Mark done and record actual: minutes; running also has distance (km); gym has a free-text note (e.g. exercises).
- Weekly target (default 4 sessions/week, editable) with this-week progress and per-type counts.

**4. Weight**
- Log weight (kg) for a date (one entry per day; re-logging overwrites).
- Line chart of entries plus 7-day average; start, current, goal, and total lost.
- Goal weight and target date set in Settings.

**5. Money**
- Allowance period: amount, start and end date (e.g. monthly or weekly).
- Log expense: amount, category (Food, Transport, School, Load/Data, Fun, Other), note.
- Shows: spent, left, days left, **safe to spend per day** = left ÷ days left, and spending by category.
- Starting a new period keeps history of old ones.

**Settings (gear on Today)**
- Name, "why" line, goal weight, target date, weekly workout target, currency symbol (default ₱ — my call, editable).
- **Backup** (download a file) and **Restore**, plus a reminder banner if no backup in 7+ days.
- Storage check: shows whether saving works and whether the app is installed.

## How it's built (builder's calls)
- Plain HTML/CSS/JavaScript, no frameworks, no build step; data in `localStorage` as one JSON object.
- `manifest.json` + service worker for install and offline.
- Mobile-first dark UI, big touch targets, chart drawn with inline SVG (no libraries).
- Files in `C:\Claude_Projects\lockin-2027\`, deployed to GitHub Pages.

## Left to the builder
- Visual details, exact wording, icon design.
