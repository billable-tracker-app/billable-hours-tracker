// Service Worker
// - The app page itself is NETWORK-FIRST: users always get the latest version
//   when online (no more hard refreshes), and the cached copy when offline.
// - Icons/manifest are cache-first (they rarely change).
// - The Firebase SDK (gstatic, versioned URLs) is cached on first use so the
//   app can start offline.
// - Firestore/auth traffic is never touched.
const CACHE = 'billable-tracker-v24';
const ASSETS = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];
const NETWORK_TIMEOUT_MS = 4000;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

function putInCache(req, res) {
  if (res && res.ok) {
    const copy = res.clone();
    caches.open(CACHE).then(c => c.put(req, copy));
  }
  return res;
}

function networkFirst(req) {
  const network = fetch(req).then(res => putInCache(req, res));
  // Fall back to cache if offline, or if the network is very slow
  const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), NETWORK_TIMEOUT_MS));
  return Promise.race([network, timeout]).catch(() =>
    caches.match(req)
      .then(r => r || caches.match('./index.html'))
      .then(r => r || network)
  );
}

function cacheFirst(req) {
  return caches.match(req).then(r => r || fetch(req).then(res => putInCache(req, res)));
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    const isPage = req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('.html');
    e.respondWith(isPage ? networkFirst(req) : cacheFirst(req));
    return;
  }
  if (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {
    e.respondWith(cacheFirst(req));
  }
  // Everything else (Firestore, Firebase Auth, Google sign-in) goes straight to the network
});
