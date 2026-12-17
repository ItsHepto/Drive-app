/* DRIVE app shell cache. Map tiles and search requests are not cached here. */
const V = 'drive-v4-13';
const SHELL = ['./', 'index.html', 'app.css', 'manifest.json', 'icon.png', 'img/sil/sedan.png', 'img/sil/hatch.png', 'img/sil/wagon.png', 'img/sil/suv.png', 'img/sil/offroad.png', 'img/sil/truck.png', 'img/sil/van.png', 'img/sil/sports.png', 'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css',
  'js/util.js', 'js/logos.js', 'js/vehicles.js', 'js/carart.js', 'js/physics.js', 'js/world.js', 'js/geo.js', 'js/state.js', 'js/gps.js', 'js/perf.js', 'js/demo.js', 'js/mapview.js', 'js/ui-core.js', 'js/photos.js', 'js/config.js', 'js/net.js', 'js/verify.js', 'js/wikigen.js', 'js/vds.js', 'js/vinscan.js', 'js/ui-add.js', 'js/ui-cat.js', 'js/ui-drive.js', 'js/social.js', 'js/cockpit.js', 'js/ui-garage.js', 'js/ui-perf.js', 'js/ui-community.js', 'js/ui-profile.js', 'js/onboard.js', 'js/main.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // network first so updates arrive; fall back to the cached shell offline
  // cache: 'no-cache' revalidates with the server, so a fresh page never runs with stale scripts from the browser's HTTP cache
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const cp = r.clone(); caches.open(V).then(c => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
