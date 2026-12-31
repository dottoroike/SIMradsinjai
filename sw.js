const CACHE_NAME = 'siradsinjai-pwa-v11';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './sirad-liquid-glass.css',
  './sirad-ui.js',
  './sirad-sync.js',
  './vendor/qr-offline.js',
  './RadRekap_Modular_1.html',
  './RadRekap_Modular_34.html',
  './RadRekap_Modular_2.html',
  './RadRekap_Modular_3.html',
  './RadRekap_Modular_4_Admin.html',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(APP_SHELL.map((url) => cache.add(url)))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Never cache Google Apps Script or external API endpoints
  if (url.hostname.includes('script.google.com') || url.hostname.includes('googleapis.com') || url.pathname.startsWith('/api/')) {
    return;
  }

  // Network-first for HTML & same-origin assets so updates arrive immediately when online,
  // with full offline fallback to Cache Storage
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html')))
    );
  }
});
