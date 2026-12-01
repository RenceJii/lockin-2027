// Offline support: serve the app from cache, update in the background.
const CACHE = 'lockin-v7'; // bump on each release so phones drop old files
const SHELL = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'js/app.js', 'js/logic.js', 'js/store.js', 'js/firebase-config.js',
  'icons/icon-192.png', 'icons/icon-512.png',
];
const SDK = 'https://www.gstatic.com/firebasejs/';
// keep in step with the SDK version in js/store.js
const SDK_FILES = ['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js'].map((f) => SDK + '10.12.2/' + f);

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(async (c) => {
    await c.addAll(SHELL);
    // sync code saved on install too, so the app syncs offline right after installing (never blocks install)
    await c.addAll(SDK_FILES).catch(() => {});
  }).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Firebase SDK files are versioned and never change: cache-first.
  if (req.url.startsWith(SDK)) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) caches.open(CACHE).then((c) => c.put(req, res.clone()));
      return res;
    })));
    return;
  }

  // Own files: answer from cache instantly, refresh the cache from the network.
  if (url.origin === location.origin) {
    e.respondWith(caches.open(CACHE).then(async (c) => {
      // the app's start page ('./' or index.html, any #tab) is stored once as index.html; other pages as themselves
      const isApp = req.mode === 'navigate' && /\/(index\.html)?$/.test(url.pathname);
      const key = isApp ? 'index.html' : req;
      const hit = await c.match(key, { ignoreSearch: true });
      const net = fetch(req).then((res) => {
        if (res.ok) c.put(key, res.clone());
        return res;
      }).catch(() => hit);
      return hit || net;
    }));
  }
  // Everything else (Firestore/Auth network calls) goes straight to the network.
});
