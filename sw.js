/* DRIVE offline cache.
   The app's own files are saved together as one version and served from the phone, so launches are fast and
   new and old files are never mixed. When a new version is published, this file changes, the phone downloads the
   whole new version in the background, and the page reloads into it at a quiet moment.
   Reference photos are kept across versions. Catalog data is fetched fresh, with the saved copy as a fallback.
   Map tiles, search and other sites are not cached here. */
const V = 'drive-v6-3';
const IMG = 'drive-img-2';
const SHELL = ['./', 'index.html', 'privacy.html', 'app.css', 'manifest.json', 'icon.png', 'fonts/fonts.css',
  'fonts/InterTight-6c70c77f.woff2', 'fonts/InterTight-8a39ba5e.woff2',
  'img/sil/sedan.png', 'img/sil/hatch.png', 'img/sil/wagon.png', 'img/sil/suv.png', 'img/sil/offroad.png', 'img/sil/truck.png', 'img/sil/van.png', 'img/sil/sports.png',
  'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css',
  'js/util.js', 'js/logos.js', 'js/vehicles.js', 'js/wikigen.js', 'js/vds.js', 'js/carart.js', 'js/physics.js', 'js/world.js', 'js/geo.js', 'js/state.js', 'js/gps.js', 'js/perf.js', 'js/demo.js', 'js/mapview.js', 'js/ui-core.js', 'js/photos.js', 'js/config.js', 'js/net.js', 'js/verify.js', 'js/ui-drive.js', 'js/social.js', 'js/cockpit.js', 'js/nav.js', 'js/ui-garage.js', 'js/vinscan.js', 'js/ui-add.js', 'js/ui-cat.js', 'js/ui-perf.js', 'js/ui-community.js', 'js/ui-profile.js', 'js/onboard.js', 'js/main.js'];

self.addEventListener('install', e => {
  // cache: 'reload' skips the browser's HTTP cache, so every file in this version comes straight from the server
  e.waitUntil(caches.open(V).then(c => Promise.all(SHELL.map(u => fetch(u, { cache: 'reload' }).then(r => { if (!r.ok) throw new Error(u + ' ' + r.status); return c.put(u, r); })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V && x !== IMG).map(x => caches.delete(x)))).then(() => self.clients.claim()));
});

const scope = new URL(self.registration.scope);
const rel = u => u.pathname.startsWith(scope.pathname) ? u.pathname.slice(scope.pathname.length) : null;

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const p = rel(u); if (p == null) return;
  // the app itself: from this version's saved copy
  if (e.request.mode === 'navigate' || SHELL.includes(p) || p === '') {
    const key = e.request.mode === 'navigate' && (p === '' || p === 'index.html') ? 'index.html' : (p || 'index.html');
    e.respondWith(caches.open(V).then(c => c.match(key).then(r => r || fetch(e.request, { cache: 'no-cache' }).then(n => { if (n.ok) c.put(key, n.clone()); return n; }))).catch(() => caches.match('index.html')));
    return;
  }
  // reference photos: file names don't change, keep them across versions
  if (p.startsWith('img/photos/')) {
    e.respondWith(caches.open(IMG).then(c => c.match(e.request).then(r => r || fetch(e.request).then(n => { if (n.ok) c.put(e.request, n.clone()); return n; }))));
    return;
  }
  // everything else (catalog data, scanner library, other images): fresh from the server, saved copy when offline
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const cp = r.clone(); caches.open(V).then(c => c.put(e.request, cp)); } return r; }).catch(() => caches.match(e.request).then(r => r || Response.error())));
});
