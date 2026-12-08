/* Kryptik — service worker, copie en cache en secours (hors ligne) */
const VERSION = 'kryptik-v1';
const FILES = ['./', 'index.html', 'docs.html', 'credits.html', 'css/style.css',
  'fonts/anta-v1-latin-regular.woff2', 'assets/setting.svg',
  'js/app.js', 'js/docs.js', 'js/i18n.js', 'js/layout.js', 'js/settings.js', 'js/wordlist.js',
  'vendor/openpgp.min.js', 'locales/en.json', 'locales/es.json', 'locales/languages.json',
  'favicon.svg', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== self.location.origin) return;
  e.respondWith(fetch(r).then((res) => {
    if (res.ok) { const c = res.clone(); caches.open(VERSION).then((x) => x.put(r, c)); }
    return res;
  }).catch(() => caches.match(r).then((m) => m || caches.match('index.html'))));
});