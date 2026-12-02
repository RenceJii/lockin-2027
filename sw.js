// Offline support: serve the app from cache, update in the background.
const CACHE = 'lockin-v12'; // bump on each release so phones drop old files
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
    // cache: 'reload' skips the browser's HTTP cache (GitHub Pages allows 10 min), so a new version never stores old files
    await c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })));
    // sync code saved on install too, so the app syncs offline right after installing (never blocks install)
    await c.addAll(SDK_FILES).catch(() => {});
  }).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const old = (await caches.keys()).filter((k) => k !== CACHE);
    await Promise.all(old.map((k) => caches.delete(k)));
    await self.clients.claim();
    // an older version was replaced (not a first install): tell open pages to switch now
    if (old.some((k) => k.startsWith('lockin-'))) {
      for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage('updated');
    }
  })());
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
      const root = new URL('./', self.location).pathname; // folder sw.js lives in, e.g. /lockin-2027/
      const isApp = req.mode === 'navigate' && (url.pathname === root || url.pathname === root + 'index.html');
      const key = isApp ? 'index.html' : req;
      const hit = await c.match(key, { ignoreSearch: true });
      // a page request can't be copied with options, so fetch it by URL
      const net = fetch(req.mode === 'navigate' ? req.url : req, { cache: 'no-cache' }).then((res) => {
        if (res.ok) c.put(key, res.clone());
        return res;
      }).catch(() => hit);
      return hit || net;
    }));
  }
  // Everything else (Firestore/Auth network calls) goes straight to the network.
});
