// Storage: local-only (localStorage) or cloud (Firebase Auth + Firestore with offline cache).
//
// Built to stay cheap for years of daily use:
// - On open, data comes from the on-device cache (0 server reads), then only records changed
//   since the last sync are fetched (query on server-set `syncedAt`).
// - Deletes are "soft" (deleted: true) so other devices learn about them through the same query.
// - A full read happens only when this device has no cache yet (new phone, cleared browser).
import { firebaseConfig } from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
const LOCAL_KEY = 'lockin.v1';
const BACKUP_EVERY = 7 * 864e5; // automatic cloud backup once a week
const BACKUPS_KEPT = 5;
const PART_CHARS = 200000; // Firestore docs max 1 MB; multi-byte chars (₱, emoji) stay well under

export const DEFAULT_SETTINGS = {
  name: '',
  why: 'Lock in. Become the 2027 version of me.',
  goalKg: '',
  startKg: '',
  targetDate: '2027-12-31',
  weeklyTarget: 4,
  currency: '₱',
  lastBackup: 0, // last downloaded backup file
  lastCloudBackup: 0, // last automatic cloud backup
};

export function createStore(onChange) {
  const state = {
    mode: 'local', // 'local' | 'cloud'
    cloudAvailable: !!firebaseConfig,
    cloudError: '',
    user: null, // { uid, email }
    syncing: false, // writes not yet confirmed by the server
    ready: false,
    authKnown: false, // true once we know signed-in vs local (so writes go to the right place)
  };
  let items = new Map();
  let settings = { ...DEFAULT_SETTINGS };
  let fb = null; // loaded SDK pieces
  let unsub = [];
  let pending = 0;
  let session = 0; // guards async work from a previous sign-in

  const notify = () => onChange && onChange();

  // ---------- local ----------
  function loadLocal() {
    try {
      const raw = JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}');
      items = new Map((raw.items || []).filter((i) => !i.deleted).map((i) => [i.id, i]));
      settings = { ...DEFAULT_SETTINGS, ...(raw.settings || {}) };
    } catch {
      items = new Map();
      settings = { ...DEFAULT_SETTINGS };
    }
  }
  function saveLocal() {
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify({ items: [...items.values()], settings }));
    } catch {
      state.cloudError = 'This device is out of storage space. Sign in to sync, or download a backup.';
    }
  }

  // ---------- cloud ----------
  async function loadSdk() {
    const [app, auth, fs] = await Promise.all([
      import(SDK + 'firebase-app.js'),
      import(SDK + 'firebase-auth.js'),
      import(SDK + 'firebase-firestore.js'),
    ]);
    const fApp = app.initializeApp(firebaseConfig);
    const db = fs.initializeFirestore(fApp, {
      localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }),
    });
    return { auth: auth.getAuth(fApp), A: auth, db, F: fs };
  }

  const userPath = (...p) => ['users', state.user.uid, ...p];
  const itemsCol = () => fb.F.collection(fb.db, ...userPath('items'));
  const settingsDoc = () => fb.F.doc(fb.db, ...userPath('meta', 'settings'));
  const backupsCol = () => fb.F.collection(fb.db, ...userPath('backups'));

  // Track writes until the server confirms them (offline writes stay pending and sync later).
  function track(promise) {
    pending++;
    state.syncing = true;
    promise
      .catch((e) => { console.warn('sync', e); state.cloudError = 'Some changes could not sync: ' + e.message; })
      .finally(() => { pending--; state.syncing = pending > 0; notify(); });
  }
  const stamp = (it) => ({ ...it, syncedAt: fb.F.serverTimestamp() });

  // Merge server/cache documents into memory. Returns the newest syncedAt seen (ms).
  function apply(docs) {
    let newest = 0;
    for (const d of docs) {
      const it = d.data({ serverTimestamps: 'estimate' });
      const ts = it.syncedAt?.toMillis?.() || 0;
      if (ts > newest) newest = ts;
      delete it.syncedAt;
      if (it.deleted) items.delete(d.id);
      else items.set(d.id, it);
    }
    return newest;
  }

  function migrateLocal(uid) {
    const flag = 'lockin.migrated.' + uid;
    if (localStorage.getItem(flag)) return;
    loadLocal();
    const local = [...items.values()];
    for (let i = 0; i < local.length; i += 400) {
      const b = fb.F.writeBatch(fb.db);
      for (const it of local.slice(i, i + 400)) b.set(fb.F.doc(itemsCol(), it.id), stamp(it));
      track(b.commit());
    }
    // only settings changed on this device, so we don't overwrite goals set on another device with defaults
    const changed = Object.fromEntries(Object.entries(settings).filter(([k, v]) => v !== DEFAULT_SETTINGS[k] && k !== 'lastCloudBackup'));
    if (Object.keys(changed).length) track(fb.F.setDoc(settingsDoc(), changed, { merge: true }));
    localStorage.setItem(flag, '1');
    localStorage.removeItem(LOCAL_KEY);
  }

  async function startCloud(user) {
    const my = ++session;
    state.mode = 'cloud';
    state.user = { uid: user.uid, email: user.email };
    state.cloudError = '';
    items = new Map();
    settings = { ...DEFAULT_SETTINGS };
    migrateLocal(user.uid);

    // 1) Instant start from this device's cache (no server reads).
    let since = 0;
    try { since = apply((await fb.F.getDocsFromCache(itemsCol())).docs); } catch { /* no cache yet */ }
    if (my !== session) return;
    state.ready = true;
    state.authKnown = true;
    notify();

    // 2) First time on this device (or cache cleared): read everything once and stamp old records.
    const fullKey = 'lockin.fullsync.' + user.uid;
    if (!since || !localStorage.getItem(fullKey)) {
      try {
        const snap = await fb.F.getDocs(itemsCol());
        if (my !== session) return;
        since = apply(snap.docs);
        const unstamped = snap.docs.filter((d) => !d.data().syncedAt);
        for (let i = 0; i < unstamped.length; i += 400) {
          const b = fb.F.writeBatch(fb.db);
          for (const d of unstamped.slice(i, i + 400)) b.set(d.ref, { syncedAt: fb.F.serverTimestamp() }, { merge: true });
          track(b.commit());
        }
        localStorage.setItem(fullKey, '1');
        notify();
      } catch (e) {
        state.cloudError = navigator.onLine ? 'Could not load your data: ' + e.message : '';
        notify();
      }
    }

    // 3) Live updates: only records changed after the last one we have (2-minute overlap for safety).
    const from = fb.F.Timestamp.fromMillis(Math.max(0, since - 120000));
    unsub.push(
      fb.F.onSnapshot(fb.F.query(itemsCol(), fb.F.where('syncedAt', '>', from)), (snap) => {
        apply(snap.docChanges().map((c) => c.doc));
        notify();
      }, (e) => { state.cloudError = e.message; notify(); })
    );
    unsub.push(
      fb.F.onSnapshot(settingsDoc(), (d) => {
        settings = { ...DEFAULT_SETTINGS, ...(d.data() || {}) };
        notify();
      }, () => {})
    );

    // 4) Weekly automatic cloud backup.
    setTimeout(() => {
      if (my === session && navigator.onLine && items.size && Date.now() - (settings.lastCloudBackup || 0) > BACKUP_EVERY) {
        api.backupToCloud().catch((e) => console.warn('auto backup', e));
      }
    }, 8000);
  }

  function stopCloud() {
    session++;
    unsub.forEach((u) => u());
    unsub = [];
    state.mode = 'local';
    state.user = null;
    loadLocal();
    state.ready = true;
    state.authKnown = true;
    notify();
  }

  // ---------- public ----------
  const api = {
    state,
    async init() {
      loadLocal();
      state.ready = true;
      if (!firebaseConfig) state.authKnown = true;
      notify();
      if (!firebaseConfig) return;
      try {
        fb = await loadSdk();
        fb.A.onAuthStateChanged(fb.auth, (user) => (user ? startCloud(user) : stopCloud()));
      } catch (e) {
        state.cloudAvailable = false;
        state.authKnown = true;
        state.cloudError = 'Could not load sync (offline on first launch?). Using this device only for now.';
        notify();
      }
    },
    all(kind) {
      const out = [];
      for (const it of items.values()) if (!kind || it.kind === kind) out.push(it);
      return out;
    },
    get(id) {
      return items.get(id);
    },
    put(item) {
      const { deleted, ...rest } = item;
      const it = { ...rest, updatedAt: Date.now() };
      items.set(it.id, it);
      if (state.mode === 'cloud') track(fb.F.setDoc(fb.F.doc(itemsCol(), it.id), stamp(it)));
      else saveLocal();
      notify();
      return it;
    },
    remove(id) {
      const it = items.get(id);
      items.delete(id);
      if (state.mode === 'cloud' && it) {
        track(fb.F.setDoc(fb.F.doc(itemsCol(), id), stamp({ id, kind: it.kind, deleted: true, updatedAt: Date.now() })));
      } else saveLocal();
      notify();
    },
    // Many writes at once (restores): batched so a year of data is a handful of requests.
    putMany(list) {
      const now = Date.now();
      const its = list.map(({ deleted, ...rest }) => ({ ...rest, updatedAt: now }));
      its.forEach((it) => items.set(it.id, it));
      if (state.mode === 'cloud') {
        for (let i = 0; i < its.length; i += 400) {
          const b = fb.F.writeBatch(fb.db);
          for (const it of its.slice(i, i + 400)) b.set(fb.F.doc(itemsCol(), it.id), stamp(it));
          track(b.commit());
        }
      } else saveLocal();
      notify();
    },
    getSettings() {
      return settings;
    },
    saveSettings(patch) {
      settings = { ...settings, ...patch };
      if (state.mode === 'cloud') track(fb.F.setDoc(settingsDoc(), settings, { merge: true }));
      else saveLocal();
      notify();
    },
    async signIn(email, pw) {
      await fb.A.signInWithEmailAndPassword(fb.auth, email, pw);
    },
    async signUp(email, pw) {
      await fb.A.createUserWithEmailAndPassword(fb.auth, email, pw);
    },
    async resetPassword(email) {
      await fb.A.sendPasswordResetEmail(fb.auth, email);
    },
    async signOut() {
      await fb.A.signOut(fb.auth);
    },
    exportBackup() {
      return { app: 'lockin-2027', version: 1, exportedAt: new Date().toISOString(), settings, items: [...items.values()] };
    },
    importBackup(obj) {
      // merge: entries with the same id are replaced by the backup's copy
      api.putMany(obj.items);
      if (obj.settings) api.saveSettings(obj.settings);
    },

    // ---- cloud backups: users/{uid}/backups/{id} + parts/{n} ----
    async backupToCloud() {
      const data = JSON.stringify(api.exportBackup());
      const id = new Date().toISOString().replace(/[:.]/g, '-');
      const parts = Math.ceil(data.length / PART_CHARS) || 1;
      const ref = fb.F.doc(backupsCol(), id);
      const b = fb.F.writeBatch(fb.db);
      for (let i = 0; i < parts; i++) b.set(fb.F.doc(ref, 'parts', String(i)), { data: data.slice(i * PART_CHARS, (i + 1) * PART_CHARS) });
      b.set(ref, { createdAt: Date.now(), count: items.size, parts });
      await b.commit();
      api.saveSettings({ lastCloudBackup: Date.now() });
      // keep only the newest few
      const list = await api.cloudBackups();
      for (const old of list.slice(BACKUPS_KEPT)) {
        const oref = fb.F.doc(backupsCol(), old.id);
        const db = fb.F.writeBatch(fb.db);
        for (let i = 0; i < old.parts; i++) db.delete(fb.F.doc(oref, 'parts', String(i)));
        db.delete(oref);
        await db.commit();
      }
      return id;
    },
    async cloudBackups() {
      const snap = await fb.F.getDocs(backupsCol());
      return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.createdAt - a.createdAt);
    },
    async readCloudBackup(id) {
      const ref = fb.F.doc(backupsCol(), id);
      const meta = (await fb.F.getDoc(ref)).data();
      let data = '';
      for (let i = 0; i < meta.parts; i++) data += (await fb.F.getDoc(fb.F.doc(ref, 'parts', String(i)))).data().data;
      return JSON.parse(data);
    },

    storageWorks() {
      try {
        localStorage.setItem('lockin.test', '1');
        localStorage.removeItem('lockin.test');
        return true;
      } catch {
        return false;
      }
    },
  };
  return api;
}
