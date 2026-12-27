// On every release, raise the number here and after ?v= below and in index.html,
// so nobody runs new pages with old scripts from their browser's cache.
const CACHE_NAME = 'weathermap-v8';
const PRECACHE = [
  './',
  './index.html',
  './css/main.css?v=8',
  './fonts/stix-two-text.woff2',
  './js/icons.js?v=8',
  './js/app.js?v=8',
  './js/map.js?v=8',
  './js/search.js?v=8',
  './js/routing.js?v=8',
  './js/weather.js?v=8',
  './js/radar.js?v=8',
  './js/route-weather.js?v=8',
  './js/eta.js?v=8',
  './js/ui.js?v=8',
  './js/geo.js?v=8',
  './js/share.js?v=8',
  './js/utils.js?v=8',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE.map((u) => new Request(u, { cache: 'reload' }))))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);

  // Network-first for API calls
  if (
    url.hostname.includes('api.open-meteo.com') ||
    url.hostname.includes('router.project-osrm.org') ||
    url.hostname.includes('nominatim.openstreetmap.org') ||
    url.hostname.includes('photon.komoot.io') ||
    url.hostname.includes('api.rainviewer.com') ||
    url.hostname.includes('tilecache.rainviewer.com')
  ) {
    e.respondWith(
      fetch(e.request).catch(() => caches.match(e.request))
    );
    return;
  }

  // Cache-first for app shell and tiles
  e.respondWith(
    caches.match(e.request).then((cached) => cached || fetch(e.request))
  );
});
