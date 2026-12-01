// Storage: local-only (localStorage) or cloud (Firebase Auth + Firestore with offline cache).
import { firebaseConfig } from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
const LOCAL_KEY = 'lockin.v1';

export const DEFAULT_SETTINGS = {
  name: '',
  why: 'Lock in. Become the 2027 version of me.',
  goalKg: '',
  startKg: '',
  targetDate: '2027-12-31',
  weeklyTarget: 4,
  currency: '₱',
  lastBackup: 0,
};

export function createStore(onChange) {
  const state = {
    mode: 'local', // 'local' | 'cloud'
    cloudAvailable: !!firebaseConfig,
    cloudError: '',
    user: null, // { uid, email }
    syncing: false, // pending writes not yet on server
    ready: false,
  };
  let items = new Map();
  let settings = { ...DEFAULT_SETTINGS };
  let fb = null; // loaded SDK pieces
  let unsub = [];

  const notify = () => onChange && onChange();

  // ---------- local ----------
  function loadLocal() {
    try {
      const raw = JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}');
      items = new Map((raw.items || []).map((i) => [i.id, i]));
      settings = { ...DEFAULT_SETTINGS, ...(raw.settings || {}) };
    } catch {
      items = new Map();
      settings = { ...DEFAULT_SETTINGS };
    }
  }
  function saveLocal() {
    localStorage.setItem(LOCAL_KEY, JSON.stringify({ items: [...items.values()], settings }));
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

  function itemsCol() {
    return fb.F.collection(fb.db, 'users', state.user.uid, 'items');
  }
  function settingsDoc() {
    return fb.F.doc(fb.db, 'users', state.user.uid, 'meta', 'settings');
  }

  async function migrateLocal(uid) {
    const flag = 'lockin.migrated.' + uid;
    if (localStorage.getItem(flag)) return;
    loadLocal();
    const local = [...items.values()];
    for (let i = 0; i < local.length; i += 400) {
      const b = fb.F.writeBatch(fb.db);
      for (const it of local.slice(i, i + 400)) b.set(fb.F.doc(itemsCol(), it.id), it);
      b.commit().catch((e) => console.warn('migrate', e));
    }
    if (local.length) fb.F.setDoc(settingsDoc(), settings, { merge: true }).catch(() => {});
    localStorage.setItem(flag, '1');
    localStorage.removeItem(LOCAL_KEY);
  }

  function startCloud(user) {
    state.mode = 'cloud';
    state.user = { uid: user.uid, email: user.email };
    items = new Map();
    settings = { ...DEFAULT_SETTINGS };
    migrateLocal(user.uid);
    unsub.push(
      fb.F.onSnapshot(itemsCol(), { includeMetadataChanges: true }, (snap) => {
        items = new Map(snap.docs.map((d) => [d.id, d.data()]));
        state.syncing = snap.metadata.hasPendingWrites;
        state.ready = true;
        notify();
      }, (e) => { state.cloudError = e.message; notify(); })
    );
    unsub.push(
      fb.F.onSnapshot(settingsDoc(), (d) => {
        settings = { ...DEFAULT_SETTINGS, ...(d.data() || {}) };
        notify();
      }, () => {})
    );
  }

  function stopCloud() {
    unsub.forEach((u) => u());
    unsub = [];
    state.mode = 'local';
    state.user = null;
    loadLocal();
    state.ready = true;
    notify();
  }

  // ---------- public ----------
  const api = {
    state,
    async init() {
      loadLocal();
      state.ready = true;
      notify();
      if (!firebaseConfig) return;
      try {
        fb = await loadSdk();
        fb.A.onAuthStateChanged(fb.auth, (user) => (user ? startCloud(user) : stopCloud()));
      } catch (e) {
        state.cloudAvailable = false;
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
      const it = { ...item, updatedAt: Date.now() };
      items.set(it.id, it);
      if (state.mode === 'cloud') {
        fb.F.setDoc(fb.F.doc(itemsCol(), it.id), it).catch((e) => console.warn(e));
      } else saveLocal();
      notify();
      return it;
    },
    remove(id) {
      items.delete(id);
      if (state.mode === 'cloud') fb.F.deleteDoc(fb.F.doc(itemsCol(), id)).catch((e) => console.warn(e));
      else saveLocal();
      notify();
    },
    getSettings() {
      return settings;
    },
    saveSettings(patch) {
      settings = { ...settings, ...patch };
      if (state.mode === 'cloud') fb.F.setDoc(settingsDoc(), settings, { merge: true }).catch((e) => console.warn(e));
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
      for (const it of obj.items) api.put(it);
      if (obj.settings) api.saveSettings(obj.settings);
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
