// Service worker : l'app s'ouvre hors-ligne, mise à jour en arrière-plan.
// Pense à incrémenter VERSION à chaque déploiement.
const VERSION = 'v1.0.0';
const CACHE = `veille-montres-${VERSION}`;
const SHELL = [
  './', './index.html', './manifest.webmanifest',
  './src/app.js', './src/scoring.js', './src/ingest.js', './src/store.js',
  './src/defaults.js', './src/geo.js', './src/styles.css',
  './icons/icon.svg', './icons/icon-192.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  // Stale-while-revalidate : réponse immédiate depuis le cache, rafraîchie en fond.
  // ignoreSearch : « ./?url=… » (partage Android) sert la même page.
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const cached = await cache.match(e.request, { ignoreSearch: true });
    const network = fetch(e.request).then((res) => {
      if (res.ok && !url.search) cache.put(e.request, res.clone());
      return res;
    }).catch(() => cached);
    return cached || network;
  }));
});
