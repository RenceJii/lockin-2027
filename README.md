# Lock In 2027

Tasks, workouts, weight and allowance in one phone app. Works offline, syncs between phone and PC.

**App:** https://rencejii.github.io/lockin-2027/
**How to use it for 30 days:** [docs/30-day-trial.md](docs/30-day-trial.md)

## Install
- **Phone:** open the link → browser menu → **Add to home screen** → open it → ⚙️ → Create account.
- **PC:** open the link in Edge/Chrome → **Install** icon → ⚙️ → Sign in.

## For development
- Run locally: `powershell -ExecutionPolicy Bypass -File serve.ps1` → http://localhost:8080 (tests: `/tests.html`).
- Use a separate test account (e.g. `you+dev@gmail.com`) so experiments don't touch real data.
- Publish: commit and push to `main`; GitHub Pages updates in about a minute and installed apps switch to the new version automatically.
- Release: bump `CACHE` in `sw.js` with every change.

## Files
| File | What it does |
|---|---|
| `index.html`, `styles.css` | Page and look |
| `js/app.js` | Screens and buttons |
| `js/logic.js` | Calculations (tested in `tests.html`) |
| `js/store.js` | Saving, sync, cloud backups |
| `js/firebase-config.js` | Firebase project connection (public by design) |
| `firestore.rules` | Database security: only you can read/write your data |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline and install |
| `guard/` | **Lock In Guard** Android app (Java, no dependencies): blocks other apps during focus. Build: `powershell -ExecutionPolicy Bypass -File guard\build.ps1` → `guard/LockInGuard.apk` |
