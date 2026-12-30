// Offline app shell. Bump VERSION whenever any file changes.
const VERSION = 'clinic-v1.1.0';
const FILES = ['./','index.html','app.css','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png',
  'app.js','alerts.js','images.js','db.js','util.js','ui.js','charts.js','backup.js','v-home.js','v-appts.js','v-patients.js','v-endo.js',
  'v-inventory.js','v-finance.js','v-staff.js','v-reports.js','v-settings.js'];
self.addEventListener('install', e => e.waitUntil(
  caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, {cache:'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('clinic-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(async c =>
    (await c.match(req, {ignoreSearch:true})) || (req.mode === 'navigate' && await c.match('index.html')) || fetch(req)));
});
