/* DRIVE — map view with two honest backends:
 *  'gl'     MapLibre GL + OpenFreeMap vector tiles (OpenStreetMap data). Used when the page can reach the tile host.
 *  'canvas' Built-in renderer. Draws the fictional demo region in demo mode, or — when no basemap can load
 *           (e.g. inside an embedded preview) — only your own recorded data on a plain grid, clearly labelled.
 */
(function (D) {
  'use strict';
  const STYLES = { dark: 'https://tiles.openfreemap.org/styles/dark', light: 'https://tiles.openfreemap.org/styles/positron', detail: 'https://tiles.openfreemap.org/styles/liberty' };
  let glOK = null; // null unknown, true reachable, false not
  async function probe() {
    if (glOK != null) return glOK;
    if (!window.maplibregl) return (glOK = false);
    try {
      const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 6000);
      const r = await fetch(STYLES.dark, { signal: ctl.signal, cache: 'force-cache' }); clearTimeout(tm);
      glOK = r.ok;
    } catch (e) { glOK = false; }
    return glOK;
  }
  const theme = () => { const m = D.S.settings.mapStyle; if (m === 'dark' || m === 'light' || m === 'detail') return m; return document.documentElement.dataset.appTheme === 'light' ? 'light' : 'dark'; };

  async function create(el, opts) {
    opts = opts || {};
    const demo = !!D.S.demo;
    const useGL = !demo && !opts.forceCanvas && await probe();
    const M = useGL ? glMap(el, opts) : canvasMap(el, opts, demo);
    M.demo = demo;
    return M;
  }

  /* ---------------- MapLibre backend ---------------- */
  function glMap(el, opts) {
    const ml = window.maplibregl;
    const M = { kind: 'gl', data: { lines: [], pts: [], heat: [], me: null }, tapFns: [], moveFns: [], followOn: false };
    const c = opts.center || { lat: 39.5, lon: -98.35 };
    const th0 = opts.theme || theme();
    const map = new ml.Map({ container: el, style: STYLES[th0], center: [c.lon, c.lat], zoom: opts.zoom != null ? opts.zoom : 3, bearing: 0, attributionControl: false, pitchWithRotate: false, touchPitch: false, dragRotate: true, maxPitch: opts.nav ? 60 : 0, fadeDuration: 120 });
    map.touchZoomRotate.enableRotation();
    map.addControl(new ml.AttributionControl({ compact: true, customAttribution: '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>' }), 'bottom-left');
    M.map = map; M.styleName = th0;
    const meEl = document.createElement('div'); meEl.className = 'me-dot'; meEl.innerHTML = '<i class="cone"></i><i class="acc"></i><b></b>';
    const meMk = new ml.Marker({ element: meEl, rotationAlignment: 'map' });
    let meAdded = false;
    const addLayers = () => {
      if (map.getSource('d-lines')) return;
      map.addSource('d-heat', { type: 'geojson', data: fc([]) });
      map.addSource('d-lines', { type: 'geojson', data: fc([]) });
      map.addSource('d-pts', { type: 'geojson', data: fc([]) });
      map.addLayer({ id: 'd-heat', type: 'heatmap', source: 'd-heat', paint: { 'heatmap-weight': ['get', 'w'], 'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 8, 6, 15, 22], 'heatmap-opacity': .75, 'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(0,0,0,0)', .2, 'rgba(47,125,255,.35)', .5, 'rgba(47,125,255,.7)', .8, 'rgba(120,190,255,.9)', 1, '#ffffff'] } });
      map.addLayer({ id: 'd-lines-case', type: 'line', source: 'd-lines', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'case'], 'line-width': ['+', ['get', 'w'], ['get', 'cw']], 'line-opacity': ['get', 'op'] } });
      map.addLayer({ id: 'd-lines', type: 'line', source: 'd-lines', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'w'], 'line-opacity': ['get', 'op'] } });
      map.addLayer({ id: 'd-pts', type: 'circle', source: 'd-pts', paint: { 'circle-radius': 7, 'circle-color': ['get', 'color'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
      map.addLayer({ id: 'd-pts-lbl', type: 'symbol', source: 'd-pts', layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-offset': [0, 1.3], 'text-anchor': 'top', 'text-optional': true }, paint: { 'text-color': M.styleName === 'light' ? '#111' : '#fff', 'text-halo-color': M.styleName === 'light' ? '#fff' : '#000', 'text-halo-width': 1.4 } });
      push();
    };
    map.on('load', addLayers); map.on('styledata', () => { if (map.isStyleLoaded()) addLayers(); });
    map.on('error', e => D.err('maplibre', e && e.error || e));
    map.on('click', e => {
      const f = map.getLayer('d-pts') ? map.queryRenderedFeatures([[e.point.x - 14, e.point.y - 14], [e.point.x + 14, e.point.y + 14]], { layers: ['d-pts'] })[0] : null;
      const pt = f ? M.data.pts.find(p => p.id === f.properties.id) : null;
      M.tapFns.forEach(fn => fn(pt, { lat: e.lngLat.lat, lon: e.lngLat.lng }));
    });
    ['dragstart', 'rotatestart', 'zoomstart', 'pitchstart'].forEach(ev => map.on(ev, e => { if (e.originalEvent) { M.followOn = false; M.moveFns.forEach(fn => fn('user')); } }));
    map.on('rotate', () => M.moveFns.forEach(fn => fn('rotate')));
    function push() {
      if (!map.getSource('d-lines')) return;
      const d = M.data;
      map.getSource('d-lines').setData(fc(d.lines.filter(l => l.pts.length > 1).map(l => ({ type: 'Feature', properties: { color: l.color || '#2f7dff', w: l.w || 4, op: l.op == null ? 1 : l.op, case: l.case || 'rgba(0,0,0,.55)', cw: l.cw || 3 }, geometry: { type: 'LineString', coordinates: l.pts.map(p => [p.lon, p.lat]) } }))));
      map.getSource('d-pts').setData(fc(d.pts.map(p => ({ type: 'Feature', properties: { id: p.id, label: p.label || '', color: p.color || '#2f7dff' }, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } }))));
      map.getSource('d-heat').setData(fc((d.heat || []).map(h => ({ type: 'Feature', properties: { w: h.w || 1 }, geometry: { type: 'Point', coordinates: [h.lon, h.lat] } }))));
    }
    M.setData = d => { Object.assign(M.data, d); push(); if ('me' in d) setMe(d.me); };
    function setMe(me) {
      if (!me || M.hideMe) { if (meAdded) { meMk.remove(); meAdded = false; } return; }
      meMk.setLngLat([me.lon, me.lat]); if (!meAdded) { meMk.addTo(map); meAdded = true; }
      meEl.classList.toggle('hdg', me.hdg != null); meEl.style.setProperty('--h', (me.hdg || 0) + 'deg');
      const mpp = 156543.03 * Math.cos(me.lat * Math.PI / 180) / Math.pow(2, map.getZoom());
      meEl.style.setProperty('--acc', Math.min(160, Math.max(16, 2 * (me.acc || 10) / mpp)) + 'px');
      if (M.followOn) map.easeTo({ center: [me.lon, me.lat], duration: 600, bearing: M.headingUp && me.hdg != null ? me.hdg : map.getBearing() });
    }
    M.view = (c, z, b, anim) => { const o = { center: [c.lon, c.lat] }; if (z != null) o.zoom = z; if (b != null) o.bearing = b; anim === false ? map.jumpTo(o) : map.easeTo(Object.assign(o, { duration: 700 })); };
    M.fit = (pts, pad) => { if (!pts.length) return; const b = D.geo.bbox(pts); map.fitBounds([[b.w, b.s], [b.e, b.n]], { padding: pad || 60, duration: 600, maxZoom: 16 }); };
    M.follow = (on, headingUp) => { M.followOn = on; M.headingUp = !!headingUp; if (on && M.data.me) map.easeTo({ center: [M.data.me.lon, M.data.me.lat], zoom: Math.max(map.getZoom(), 14), duration: 600 }); };
    M.zoomBy = d => map.easeTo({ zoom: map.getZoom() + d, duration: 300 });
    M.north = () => map.easeTo({ bearing: 0, duration: 400 });
    M.bearing = () => map.getBearing();
    M.zoom = () => map.getZoom();
    M.center = () => { const c = map.getCenter(); return { lat: c.lat, lon: c.lng }; };
    M.setTheme = t => { t = t || opts.theme || theme(); if (t === M.styleName) return; M.styleName = t; map.setStyle(STYLES[t]); };
    // navigation camera: heading-up, tilted, with the vehicle low on screen (fy = fraction of height)
    M.nav = (on, fy) => { M.navOn = !!on; M.hideMe = !!on; M.fy = fy || .68; if (!on) map.easeTo({ pitch: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 400 }); if (meAdded && on) { meMk.remove(); meAdded = false; } };
    M.navCam = (c, hdg, z, ms) => { const h = el.clientHeight || 600; map.easeTo({ center: [c.lon, c.lat], bearing: hdg == null ? map.getBearing() : hdg, zoom: z, pitch: 52, padding: { top: Math.max(0, (2 * M.fy - 1) * h), bottom: 0, left: 0, right: 0 }, duration: ms, easing: t => t }); };
    M.overview = (pts, pad) => { if (!pts.length) return; const b = D.geo.bbox(pts); map.fitBounds([[b.w, b.s], [b.e, b.n]], { padding: pad || 60, pitch: 0, bearing: 0, duration: 700, maxZoom: 16 }); };
    M.onTap = fn => M.tapFns.push(fn); M.onMove = fn => M.moveFns.push(fn);
    const mk = new Map();
    M.setMarkers = list => {
      const seen = new Set();
      (list || []).forEach(o => {
        seen.add(o.id); let r = mk.get(o.id);
        if (!r) { const e = document.createElement('div'); e.className = 'mk ' + (o.cls || ''); r = { e, m: new ml.Marker({ element: e, anchor: o.anchor || 'center' }), h: null }; r.m.setLngLat([o.lon, o.lat]).addTo(map); mk.set(o.id, r); }
        if (r.h !== o.html) { r.e.innerHTML = o.html; r.h = o.html; }
        r.e.className = 'mk ' + (o.cls || ''); r.e.onclick = o.onTap ? ev => { ev.stopPropagation(); o.onTap(o); } : null;
        r.m.setLngLat([o.lon, o.lat]); if (o.z != null) r.e.style.zIndex = o.z;
      });
      mk.forEach((r, id) => { if (!seen.has(id)) { r.m.remove(); mk.delete(id); } });
    };
    M.resize = () => map.resize();
    M.destroy = () => { try { map.remove(); } catch (e) { } };
    M.attribution = 'OpenFreeMap · © OpenMapTiles · © OpenStreetMap contributors';
    return M;
  }
  const fc = f => ({ type: 'FeatureCollection', features: f });

  /* ---------------- Canvas backend ---------------- */
  const TS = 256, Z0 = 14;
  const mx = lon => (lon + 180) / 360, my = lat => { const s = Math.sin(lat * Math.PI / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
  const unx = x => x * 360 - 180, uny = y => { const n = Math.PI - 2 * Math.PI * y; return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); };
  let demoBase = null;
  function demoGeometry() {
    if (demoBase) return demoBase;
    const W = D.world, o = D.demo.origin, ox = mx(o.lon), oy = my(o.lat), K = TS * Math.pow(2, Z0);
    const P = p => { const ll = D.demo.toLL(p[0], p[1]); return [(mx(ll.lon) - ox) * K, (my(ll.lat) - oy) * K]; };
    const byType = {};
    W.live.forEach(e => { const p = byType[e.type] || (byType[e.type] = new Path2D()); e.pts.forEach((q, i) => { const s = P(q); i ? p.lineTo(s[0], s[1]) : p.moveTo(s[0], s[1]); }); });
    const land = new Path2D(); const sea = []; for (let y = 0; y <= W.H; y += 500) sea.push(P([W.coastX(y), y]));
    land.moveTo(P([-4000, -4000])[0], P([-4000, -4000])[1]); sea.forEach(s => land.lineTo(s[0], s[1])); land.lineTo(P([-4000, W.H + 4000])[0], P([-4000, W.H + 4000])[1]); land.closePath();
    const lake = new Path2D(); const L = W.lake; if (L) { for (let a = 0; a <= 64; a++) { const t = a / 64 * Math.PI * 2; const s = P([L.x + Math.cos(t) * L.rx, L.y + Math.sin(t) * L.ry]); a ? lake.lineTo(s[0], s[1]) : lake.moveTo(s[0], s[1]); } }
    const towns = W.towns.map(t => ({ name: t.name, city: t.city, xy: P([t.x, t.y]) }));
    const names = []; W.live.forEach(e => { if (e.len > 1500 && (e.type === 'highway' || e.type === 'scenic' || e.type === 'arterial')) { const m = e.pts[Math.floor(e.pts.length / 2)], n2 = e.pts[Math.min(e.pts.length - 1, Math.floor(e.pts.length / 2) + 2)]; names.push({ n: e.name, xy: P(m), ang: Math.atan2(P(n2)[1] - P(m)[1], P(n2)[0] - P(m)[0]) }); } });
    return (demoBase = { ox, oy, K, byType, land, lake, towns, names });
  }
  function canvasMap(el, opts, demo) {
    el.innerHTML = ''; const stage = document.createElement('div'); stage.className = 'mv-stage'; el.appendChild(stage); const cv = document.createElement('canvas'); cv.className = 'mv-canvas'; stage.appendChild(cv);
    const tag = document.createElement('div'); tag.className = 'mv-tag'; el.appendChild(tag);
    tag.textContent = demo ? 'Demo map · fictional region' : 'Basemap offline here · your recorded data only';
    const ctx = cv.getContext('2d');
    const mkLayer = document.createElement('div'); mkLayer.className = 'mv-mks'; stage.appendChild(mkLayer);
    const mks = new Map();
    const M = { kind: 'canvas', data: { lines: [], pts: [], heat: [], me: null }, tapFns: [], moveFns: [], followOn: false, headingUp: false, fy: .5, th: opts.theme || null };
    const TH = () => M.th || theme();
    const c0 = opts.center || (demo ? D.demo.toLL(19500, 15500) : { lat: 39.5, lon: -98.35 });
    const cam = { x: mx(c0.lon), y: my(c0.lat), z: opts.zoom != null ? opts.zoom : (demo ? 12 : 4), b: 0 };
    let raf = 0, dirty = true, anim = null;
    const scale = () => TS * Math.pow(2, cam.z);
    const toScr = (lat, lon, w, h) => { const s = scale(); let x = (mx(lon) - cam.x) * s, y = (my(lat) - cam.y) * s; const r = -cam.b * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r); return [w / 2 + x * cs - y * sn, h * M.fy + x * sn + y * cs]; };
    const fromScr = (px, py, w, h) => { const s = scale(); const r = cam.b * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r); const x = px - w / 2, y = py - h * M.fy; const X = x * cs - y * sn, Y = x * sn + y * cs; return { lon: unx(cam.x + X / s), lat: uny(cam.y + Y / s) }; };
    const pal = () => TH() !== 'dark' ? { bg: '#e8e6e1', land: '#f2f0eb', sea: '#c9d6e3', road: { highway: '#f5c36b', arterial: '#ffffff', scenic: '#ffffff', local: '#ffffff' }, casing: '#c9c4bb', lbl: '#3a3d44', halo: '#f2f0eb', grid: 'rgba(0,0,0,.06)' } : { bg: '#07080a', land: '#101215', sea: '#0a1622', road: { highway: '#5d6470', arterial: '#3d424b', scenic: '#3d424b', local: '#2a2e35' }, casing: '#050607', lbl: '#a9aeb7', halo: '#07080a', grid: 'rgba(255,255,255,.045)' };
    function draw() {
      raf = requestAnimationFrame(draw);
      if (anim) { const t = Math.min(1, (performance.now() - anim.t0) / anim.d), e = anim.lin ? t : 1 - Math.pow(1 - t, 3); cam.x = anim.a.x + (anim.b.x - anim.a.x) * e; cam.y = anim.a.y + (anim.b.y - anim.a.y) * e; cam.z = anim.a.z + (anim.b.z - anim.a.z) * e; cam.b = anim.a.b + (anim.b.b - anim.a.b) * e; dirty = true; if (t >= 1) anim = null; }
      if (!dirty) return; dirty = false;
      const dpr = Math.min(M.navOn ? 1.5 : 2, devicePixelRatio || 1), w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) { dirty = true; return; }
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
      const P = pal(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = demo ? P.sea : P.bg; ctx.fillRect(0, 0, w, h);
      const s = scale();
      if (demo) {
        const G = demoGeometry(), k = s / G.K;
        ctx.save(); ctx.translate(w / 2, h * M.fy); ctx.rotate(-cam.b * Math.PI / 180); ctx.translate((G.ox - cam.x) * s, (G.oy - cam.y) * s); ctx.scale(k, k);
        ctx.fillStyle = P.land; ctx.fill(G.land); ctx.fillStyle = P.sea; ctx.fill(G.lake);
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        const zw = Math.min(2.4, Math.max(.6, Math.pow(2, cam.z - 12)));
        ['local', 'arterial', 'scenic', 'highway'].forEach(t => { if (!G.byType[t]) return; if (t === 'local' && cam.z < 11.5) return; const wd = { highway: 4.2, arterial: 3, scenic: 3, local: 2 }[t] * zw; ctx.strokeStyle = P.casing; ctx.lineWidth = (wd + 2) / k; ctx.stroke(G.byType[t]); ctx.strokeStyle = P.road[t]; ctx.lineWidth = wd / k; ctx.stroke(G.byType[t]); });
        ctx.restore();
        ctx.font = '600 12px "Inter Tight",system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        if (cam.z >= 12.5) G.names.forEach(n => { const ll = { lon: unx(G.ox + n.xy[0] / G.K), lat: uny(G.oy + n.xy[1] / G.K) }; const q = toScr(ll.lat, ll.lon, w, h); if (q[0] < -50 || q[0] > w + 50 || q[1] < -20 || q[1] > h + 20) return; ctx.save(); ctx.translate(q[0], q[1]); let a = n.ang - cam.b * Math.PI / 180; if (Math.cos(a) < 0) a += Math.PI; ctx.rotate(a); ctx.font = '500 10.5px "Inter Tight",system-ui,sans-serif'; ctx.lineWidth = 3; ctx.strokeStyle = P.halo; ctx.strokeText(n.n, 0, -1); ctx.fillStyle = P.lbl; ctx.fillText(n.n, 0, -1); ctx.restore(); });
        G.towns.forEach(t => { if (!t.city && cam.z < 11.4) return; const ll = { lon: unx(G.ox + t.xy[0] / G.K), lat: uny(G.oy + t.xy[1] / G.K) }; const q = toScr(ll.lat, ll.lon, w, h); ctx.font = (t.city ? '700 13.5px' : '600 11.5px') + ' "Inter Tight",system-ui,sans-serif'; ctx.lineWidth = 3.5; ctx.strokeStyle = P.halo; ctx.strokeText(t.name, q[0], q[1]); ctx.fillStyle = TH() !== 'dark' ? '#111' : '#e9ebee'; ctx.fillText(t.name, q[0], q[1]); });
      } else {
        // plain grid; no geography is drawn because none is available
        const step = 64; ctx.strokeStyle = P.grid; ctx.lineWidth = 1; ctx.beginPath(); const offx = ((-cam.x * s) % step + step) % step, offy = ((-cam.y * s) % step + step) % step;
        for (let x = offx - step * 4; x < w + step * 4; x += step) { ctx.moveTo(x, -h); ctx.lineTo(x, h * 2); } for (let y = offy - step * 4; y < h + step * 4; y += step) { ctx.moveTo(-w, y); ctx.lineTo(w * 2, y); } ctx.stroke();
      }
      // heat
      if (M.data.heat && M.data.heat.length) { ctx.save(); ctx.globalCompositeOperation = TH() !== 'dark' ? 'multiply' : 'lighter'; M.data.heat.forEach(hh => { const q = toScr(hh.lat, hh.lon, w, h); if (q[0] < -20 || q[0] > w + 20 || q[1] < -20 || q[1] > h + 20) return; const r = Math.max(3, 1.4 * Math.pow(2, cam.z - 12)); ctx.fillStyle = 'rgba(47,125,255,.18)'; ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, 7); ctx.fill(); }); ctx.restore(); }
      // lines
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      M.data.lines.forEach(l => { if (l.pts.length < 2) return; ctx.beginPath(); l.pts.forEach((p, i) => { const q = toScr(p.lat, p.lon, w, h); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.globalAlpha = l.op == null ? 1 : l.op; ctx.strokeStyle = l.case || 'rgba(0,0,0,.5)'; ctx.lineWidth = (l.w || 4) + (l.cw || 3); ctx.stroke(); ctx.strokeStyle = l.color || '#2f7dff'; ctx.lineWidth = l.w || 4; if (l.dash) ctx.setLineDash(l.dash); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; });
      // points
      M.hits = [];
      M.data.pts.forEach(p => { const q = toScr(p.lat, p.lon, w, h); if (q[0] < -30 || q[0] > w + 30 || q[1] < -30 || q[1] > h + 30) return; ctx.fillStyle = p.color || '#2f7dff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(q[0], q[1], 7, 0, 7); ctx.fill(); ctx.stroke(); if (p.label && cam.z > 11) { ctx.font = '600 11.5px "Inter Tight",system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = P.halo; ctx.strokeText(p.label, q[0], q[1] + 19); ctx.fillStyle = TH() !== 'dark' ? '#111' : '#fff'; ctx.fillText(p.label, q[0], q[1] + 19); } M.hits.push({ x: q[0], y: q[1], p }); });
      // me
      const me = M.hideMe ? null : M.data.me;
      if (me) {
        const q = toScr(me.lat, me.lon, w, h), mpp = 40075016 * Math.cos(me.lat * Math.PI / 180) / s;
        ctx.fillStyle = 'rgba(47,125,255,.14)'; ctx.beginPath(); ctx.arc(q[0], q[1], Math.min(140, Math.max(12, (me.acc || 10) / mpp)), 0, 7); ctx.fill();
        if (me.hdg != null) { const a = (me.hdg - cam.b - 90) * Math.PI / 180; const g = ctx.createRadialGradient(q[0], q[1], 4, q[0], q[1], 46); g.addColorStop(0, 'rgba(47,125,255,.55)'); g.addColorStop(1, 'rgba(47,125,255,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.arc(q[0], q[1], 46, a - .45, a + .45); ctx.closePath(); ctx.fill(); }
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(q[0], q[1], 9, 0, 7); ctx.fill(); ctx.fillStyle = '#2f7dff'; ctx.beginPath(); ctx.arc(q[0], q[1], 6.5, 0, 7); ctx.fill();
      }
      mks.forEach(r => { const q = toScr(r.o.lat, r.o.lon, w, h); const off = q[0] < -60 || q[0] > w + 60 || q[1] < -60 || q[1] > h + 60; r.e.style.display = off ? 'none' : ''; r.e.style.transform = 'translate(' + q[0].toFixed(1) + 'px,' + q[1].toFixed(1) + 'px) translate(-50%,' + (r.o.anchor === 'bottom' ? '-100%' : '-50%') + ')'; });
    }
    raf = requestAnimationFrame(draw);
    // gestures
    const pts = new Map(); let start = null, moved = false;
    const snap = () => ({ cam: Object.assign({}, cam), p: Array.from(pts.values()).map(p => ({ x: p.x, y: p.y })) });
    cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); start = snap(); moved = false; anim = null; });
    cv.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const P = Array.from(pts.values()), c = start.cam, s = TS * Math.pow(2, c.z);
      if (P.length === 1 && start.p.length === 1) {
        const dx = P[0].x - start.p[0].x, dy = P[0].y - start.p[0].y; if (Math.hypot(dx, dy) > 6) { if (!moved) { M.followOn = false; M.moveFns.forEach(f => f('user')); } moved = true; }
        const r = c.b * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r); cam.x = c.x - (dx * cs - dy * sn) / s; cam.y = c.y - (dx * sn + dy * cs) / s;
      } else if (P.length >= 2 && start.p.length >= 2) {
        if (!moved) { M.followOn = false; M.moveFns.forEach(f => f('user')); } moved = true;
        const d0 = Math.hypot(start.p[1].x - start.p[0].x, start.p[1].y - start.p[0].y), d1 = Math.hypot(P[1].x - P[0].x, P[1].y - P[0].y);
        const a0 = Math.atan2(start.p[1].y - start.p[0].y, start.p[1].x - start.p[0].x), a1 = Math.atan2(P[1].y - P[0].y, P[1].x - P[0].x);
        cam.z = D.clamp(c.z + Math.log2(d1 / d0), 2, 19); cam.b = c.b - (a1 - a0) * 180 / Math.PI; M.moveFns.forEach(f => f('rotate'));
      }
      dirty = true;
    });
    const up = e => { if (!pts.has(e.pointerId)) return; const tap = !moved && pts.size === 1, p = pts.get(e.pointerId); pts.delete(e.pointerId); start = snap(); if (tap) { const r = cv.getBoundingClientRect(), x = p.x - r.left, y = p.y - r.top; let best = null, bd = 22; (M.hits || []).forEach(hh => { const d = Math.hypot(hh.x - x, hh.y - y); if (d < bd) { bd = d; best = hh.p; } }); const ll = fromScr(x, y, el.clientWidth, el.clientHeight); M.tapFns.forEach(f => f(best, ll)); } };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', e => { e.preventDefault(); cam.z = D.clamp(cam.z + (e.deltaY < 0 ? .25 : -.25), 2, 19); dirty = true; }, { passive: false });
    cv.addEventListener('dblclick', () => { M.zoomBy(1); });
    const go = (c, z, b) => { anim = { t0: performance.now(), d: 600, a: Object.assign({}, cam), b: { x: c ? mx(c.lon) : cam.x, y: c ? my(c.lat) : cam.y, z: z != null ? z : cam.z, b: b != null ? b : cam.b } }; if (anim.b.b - anim.a.b > 180) anim.a.b += 360; if (anim.a.b - anim.b.b > 180) anim.a.b -= 360; };
    M.setData = d => { Object.assign(M.data, d); if (M.followOn && d.me) go(d.me, Math.max(cam.z, 14.5), M.headingUp && d.me.hdg != null ? d.me.hdg : null); dirty = true; };
    M.view = (c, z, b, a) => { if (a === false) { cam.x = mx(c.lon); cam.y = my(c.lat); if (z != null) cam.z = z; if (b != null) cam.b = b; dirty = true; } else go(c, z, b); };
    M.fit = (P, pad) => { if (!P.length) return; const b = D.geo.bbox(P); const w = el.clientWidth || 360, h = el.clientHeight || 600; pad = pad || 60; const dx = mx(b.e) - mx(b.w), dy = my(b.s) - my(b.n); const z = Math.min(17, Math.log2(Math.min((w - pad * 2) / Math.max(1e-9, dx * TS), (h - pad * 2) / Math.max(1e-9, dy * TS)))); go({ lat: (b.s + b.n) / 2, lon: (b.w + b.e) / 2 }, z, 0); };
    M.follow = (on, hu) => { M.followOn = on; M.headingUp = !!hu; if (on && M.data.me) go(M.data.me, Math.max(cam.z, 14.5)); };
    M.zoomBy = d => go(null, D.clamp(cam.z + d, 2, 19));
    M.north = () => go(null, null, 0);
    M.bearing = () => cam.b; M.zoom = () => cam.z; M.center = () => ({ lat: uny(cam.y), lon: unx(cam.x) });
    M.setTheme = t => { if (t) M.th = t; dirty = true; };
    // navigation camera: tilt the stage with CSS perspective around the vehicle's screen point
    const TILT = 38;
    function layoutTilt() {
      const W = el.clientWidth, H = el.clientHeight; if (!W || !H) return;
      if (!M.navOn || M.flat) { stage.style.cssText = ''; M.fy = .5; dirty = true; return; }
      const t = TILT * Math.PI / 180, p = 1.5 * H, F = M.fyN * H, ct = Math.cos(t), st = Math.sin(t);
      const Dt = F * p / (p * ct - F * st), Db = (H - F) * p / (p * ct + (H - F) * st), k = p / (p + Dt * st), SW = W / k * 1.04;
      stage.style.cssText = 'left:' + ((W - SW) / 2).toFixed(1) + 'px;top:' + (F - Dt).toFixed(1) + 'px;width:' + SW.toFixed(1) + 'px;height:' + (Dt + Db + 2).toFixed(1) + 'px;right:auto;bottom:auto;transform-origin:50% ' + Dt.toFixed(1) + 'px;transform:perspective(' + p.toFixed(0) + 'px) rotateX(' + TILT + 'deg)';
      M.fy = Dt / (Dt + Db + 2); dirty = true;
    }
    M.nav = (on, fy) => { M.navOn = !!on; M.hideMe = !!on; M.fyN = fy || .68; M.flat = false; layoutTilt(); };
    M.navCam = (c, hdg, z, ms) => { if (M.flat) { M.flat = false; layoutTilt(); } anim = { t0: performance.now(), d: ms, lin: true, a: Object.assign({}, cam), b: { x: mx(c.lon), y: my(c.lat), z, b: hdg == null ? cam.b : hdg } }; if (anim.b.b - anim.a.b > 180) anim.a.b += 360; if (anim.a.b - anim.b.b > 180) anim.a.b -= 360; };
    M.overview = (P, pad) => { M.flat = true; layoutTilt(); M.fit(P, pad); };
    M.setMarkers = list => {
      const seen = new Set();
      (list || []).forEach(o => {
        seen.add(o.id); let r = mks.get(o.id);
        if (!r) { const e = document.createElement('div'); mkLayer.appendChild(e); r = { e, h: null }; mks.set(o.id, r); }
        r.o = o; if (r.h !== o.html) { r.e.innerHTML = o.html; r.h = o.html; }
        r.e.className = 'mk ' + (o.cls || ''); r.e.onclick = o.onTap ? ev => { ev.stopPropagation(); o.onTap(o); } : null; if (o.z != null) r.e.style.zIndex = o.z;
      });
      mks.forEach((r, id) => { if (!seen.has(id)) { r.e.remove(); mks.delete(id); } });
      dirty = true;
    };
    M.onTap = fn => M.tapFns.push(fn); M.onMove = fn => M.moveFns.push(fn);
    M.resize = () => { dirty = true; };
    M.destroy = () => cancelAnimationFrame(raf);
    M.attribution = demo ? 'Fictional demo region · not real geography' : '';
    new ResizeObserver(() => { if (M.navOn) layoutTilt(); dirty = true; }).observe(el);
    return M;
  }

  /* ---------------- hosted-only services (honest failure in sandboxes) ---------------- */
  async function search(q, near) {
    if (D.S.demo) { q = q.toLowerCase(); const W = D.world; return W.towns.filter(t => t.name.toLowerCase().includes(q)).concat(W.pois.filter(p => p.name.toLowerCase().includes(q))).slice(0, 12).map(t => Object.assign({ name: t.name, sub: t.city ? 'City · demo region' : t.kind ? (t.label + ' · demo region') : 'Town · demo region', node: t.node != null ? t.node : t.id }, D.demo.toLL(t.x, t.y))); }
    const u = 'https://photon.komoot.io/api/?limit=10&q=' + encodeURIComponent(q) + (near ? '&lat=' + near.lat.toFixed(3) + '&lon=' + near.lon.toFixed(3) : '');
    const r = await fetch(u); if (!r.ok) throw new Error('Search service returned ' + r.status);
    const j = await r.json();
    return j.features.map(f => { const p = f.properties; return { name: p.name || p.street || 'Unnamed', sub: [p.city, p.state, p.country].filter(Boolean).join(', '), lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] }; });
  }
  async function route(a, b) {
    if (D.S.demo) {
      const W = D.world, na = W.nearestNode(D.demo.toXY(a).x, D.demo.toXY(a).y), nb = b.node != null ? W.nodes[b.node] : W.nearestNode(D.demo.toXY(b).x, D.demo.toXY(b).y);
      const line = D.demo.routeLine(na.id, nb.id); if (!line) throw new Error('No route in the demo region');
      const pts = line.map(p => D.demo.toLL(p.x, p.y)); const len = D.geo.length(pts);
      const dur = line.reduce((acc, p, i) => i ? acc + Math.hypot(p.x - line[i - 1].x, p.y - line[i - 1].y) / (p.lim * 0.44704 * .85) : 0, 0);
      // turn-by-turn steps come from where the street name changes; limits are the demo region's own posted limits
      const out = { pts, dist: len, dur, src: 'Demo region router', names: line.map(p => p.name), lim: line.slice(1).map(p => p.lim ? p.lim * 0.44704 : null), limSrc: 'Demo region (fictional)' };
      out.steps = D.nav ? D.nav.stepsFromNames(out) : [];
      return out;
    }
    const base = 'https://router.project-osrm.org/route/v1/driving/' + a.lon.toFixed(6) + ',' + a.lat.toFixed(6) + ';' + b.lon.toFixed(6) + ',' + b.lat.toFixed(6) + '?overview=full&geometries=polyline&steps=true';
    let r = await fetch(base + '&annotations=maxspeed'); if (!r.ok) r = await fetch(base); // not every server offers speed-limit annotations
    if (!r.ok) throw new Error('Routing service returned ' + r.status);
    const j = await r.json(); if (!j.routes || !j.routes.length) throw new Error('No route found');
    const rt = j.routes[0]; const out = { pts: D.geo.decode(rt.geometry), dist: rt.distance, dur: rt.duration, src: 'OSRM public demo server (OpenStreetMap data)' };
    try { if (D.nav) D.nav.fromOSRM(out, rt); } catch (e) { D.err('route steps', e); out.steps = []; }
    return out;
  }
  async function reverse(p) {
    if (D.S.demo) { const xy = D.demo.toXY(p); const e = D.world.nearestEdgePoint(xy.x, xy.y); return e ? e.e.name : null; }
    const r = await fetch('https://photon.komoot.io/reverse?lat=' + p.lat.toFixed(4) + '&lon=' + p.lon.toFixed(4) + '&limit=1'); if (!r.ok) return null;
    const j = await r.json(); const f = j.features && j.features[0]; if (!f) return null; const q = f.properties; return q.street || q.name || null;
  }
  D.mapview = { create, probe, search, route, reverse, theme, STYLES, glReachable: () => glOK };
})(window.D);
