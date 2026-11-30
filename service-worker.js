/* Static application shell cache. Supabase/API requests are deliberately never cached. */
const CACHE_NAME = 'needslist-shell-v3.2.18';
const APP_FILES = [
  './', './index.html', './admin.html', './enterprise.html', './reports.html',
  './dashboard.html', './qa.html', './proposal.html', './portfolio.html',
  './monitoring.html', './assistance.html', './forms.html',
  './assets/css/style.css', './assets/css/ui-polish.css', './assets/js/ui-motion.js', './assets/js/common.js', './assets/js/config.js', './assets/js/pwa.js',
  './manifest.webmanifest',
  './assets/fonts/ibm-plex-sans-latin-400-normal.woff2', './assets/fonts/ibm-plex-sans-latin-500-normal.woff2', './assets/fonts/ibm-plex-sans-latin-600-normal.woff2', './assets/fonts/ibm-plex-sans-cyrillic-400-normal.woff2', './assets/fonts/ibm-plex-sans-cyrillic-500-normal.woff2', './assets/fonts/ibm-plex-sans-cyrillic-600-normal.woff2', './assets/fonts/source-serif-4-latin-500-normal.woff2', './assets/fonts/source-serif-4-latin-600-normal.woff2', './assets/fonts/source-serif-4-cyrillic-500-normal.woff2', './assets/fonts/source-serif-4-cyrillic-600-normal.woff2', './offline.html', './assets/icons/icon-192.png', './assets/icons/icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith('needslist-shell-') && key !== CACHE_NAME).map(key => caches.delete(key))
  )).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then(response => {
      const copy = response.clone();
      caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
      return response;
    }).catch(async () => (await caches.match(request)) || (await caches.match('./offline.html'))));
    return;
  }

  event.respondWith(caches.match(request).then(cached => {
    const network = fetch(request).then(response => {
      if (response && response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
      }
      return response;
    }).catch(() => cached);
    return cached || network;
  }));
});
