const CACHE_NAME = 'river-monitor-demo-v4';
const APP_SHELL = [
  '/',
  '/office',
  '/control',
  '/index.html',
  '/office.html',
  '/control.html',
  '/shared/ws-client.js',
  '/office-screen.js',
  '/office.js',
  '/control.js',
  '/pole.js',
  '/pole.css',
  '/office.css',
  '/control.css',
  '/manifest.webmanifest',
  '/icon-192.png',
  '/icon-512.png',
  '/assets/office-screens/river-condition-history.png',
  '/assets/office-screens/upstream-station-reference.png',
  '/assets/office-screens/midstream-station-reference.png',
  '/assets/office-screens/downstream-station-reference.png',
  '/assets/office-screens/forecast-reference.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') {
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) {
        return cached;
      }
      return fetch(event.request).then((response) => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        return response;
      }).catch(() => caches.match('/office'));
    })
  );
});
