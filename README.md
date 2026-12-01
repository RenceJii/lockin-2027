# Lock In 2027: setup guide

**Live app:** https://rencejii.github.io/lockin-2027/
(Firebase project `lockin-2027` and GitHub Pages are already set up; steps 1–2 below are done.)

The app already works **right now in local-only mode** (data saved on one device).
Do steps 1–3 to sync your phone and PC and install it.

## Step 1: Firebase (sync between phone and PC, about 10 min)
1. Go to https://console.firebase.google.com → **Add project** → name it `lockin-2027` → you can turn Google Analytics off → Create.
2. On the project home, click the **</>** (Web) icon → nickname `lockin` → **Register app**. (Skip Firebase Hosting.)
3. Copy the `firebaseConfig = { ... }` block it shows. Open `js/firebase-config.js`, replace `null` with that `{ ... }` object, and save.
4. Left menu → **Build → Authentication** → Get started → **Email/Password** → Enable → Save.
5. Left menu → **Build → Firestore Database** → Create database → choose a location near you (e.g. `asia-southeast1`) → start in **production mode**.
6. In Firestore → **Rules** tab → paste the contents of `firestore.rules` → **Publish**.

## Step 2: Put it online for free (GitHub Pages)
1. Create a free account at https://github.com → **New repository** → name `lockin-2027` → Public → Create.
2. On the repo page click **uploading an existing file** → drag in everything inside the `lockin-2027` folder (except `docs`, `serve.ps1`, `tests.html` if you like) → Commit.
3. Repo → **Settings → Pages** → Source: *Deploy from a branch* → Branch `main`, folder `/ (root)` → Save.
4. After ~1 minute your app is at `https://<your-username>.github.io/lockin-2027/`.
5. Back in Firebase → Authentication → **Settings → Authorized domains** → Add `<your-username>.github.io`.

## Step 3: Install it
- **Huawei nova 9:** open the link in Huawei Browser → menu ☰ → **Add to home screen**. (For full-screen, use Microsoft Edge or Firefox from AppGallery → menu → *Add to phone / Install*.)
- **PC:** open the link in Edge or Chrome → click the **Install** icon in the address bar.
- Open the app → ⚙️ → **Create account** on the first device, **Sign in** with the same email/password on the other.

Open it once while online after installing so it can save itself for offline use. After that, it works without internet and syncs when you reconnect.

## Updating the app later
Upload changed files to the GitHub repo again. Devices pick up the new version after opening the app twice.

## Testing on this PC
`powershell -ExecutionPolicy Bypass -File serve.ps1` then open http://localhost:8080 (logic tests: http://localhost:8080/tests.html).
