// Keeps a copy of the app on the device so it opens at once and works offline.
// Bump VERSION with every change to any file below, or installed copies keep the old one.
// Clothes are not in here: they live in the browser's database (data.js).
const VERSION = 'wardrobe-23';
const FILES = ['./', 'data.js', 'samples.js', 'images.js', 'sell.js', 'app.js', 'DATA-FORMAT.md', 'manifest.webmanifest', 'fonts/figtree.woff2', 'fonts/newsreader.woff2',
  'icons/hanger.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'vendor/qrcode-2.0.4.js', 'vendor/jsqr-1.4.0.js',
  'print/pdf.js', 'print/jspdf-4.2.1.umd.min.js', 'print/figtree.ttf', 'print/newsreader.ttf'];

const fill = c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })));
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(fill).then(() => self.skipWaiting())));
// Other apps on the same address keep their own caches, so only this app's old ones are removed.
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(all => Promise.all(all.filter(k => /^wardrobe-\d+$/.test(k) && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
// Always from the copy, so every file on a page comes from the same version. A new version is fetched in the background
// and shows the next time the app is opened.
self.addEventListener('fetch', e => {
  const { request } = e, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(async c => {
    const hit = await c.match(request.mode === 'navigate' ? './' : request, { ignoreSearch: true });
    if (hit) return hit;
    // The copy can be cleared from outside, for example by another app on the same address. Put it back.
    if (!await c.match('./')) e.waitUntil(fill(c).catch(() => {}));
    return fetch(request);
  }));
});
