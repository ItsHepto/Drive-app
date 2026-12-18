/* DRIVE — Turn-by-turn navigation.
 * Big maneuver banner, heading-up tilted map, remaining route line, speed, arrival time and spoken prompts.
 * Directions come from the route the driver planned: OSRM (OpenStreetMap data) or, in demo mode, the fictional
 * demo region. There is no live traffic: times are the router's estimates. Speed limits are shown only when the
 * route data includes them. Like drive mode, it is built to be glanced at, not operated, while moving.
 */
(function (D) {
  'use strict';
  const esc = s => D.esc(s);
  const FY = .7; // vehicle sits 70% of the way down the map
  let el = null, M = null, unsub = null, unsubR = null, tick = 0;
  const N = {};

  /* ---------------- route geometry ---------------- */
  function prep(r) {
    if (r.cum) return r;
    const c = [0]; for (let i = 1; i < r.pts.length; i++) c.push(c[i - 1] + D.geo.dist(r.pts[i - 1], r.pts[i]));
    r.cum = c; r.len = c[c.length - 1] || 0; return r;
  }
  function idxAt(r, s) { const c = r.cum; let lo = 0, hi = c.length - 1; if (s <= 0) return 0; if (s >= c[hi]) return Math.max(0, hi - 1); while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; } return lo; }
  function atAlong(r, s) { const i = idxAt(r, s), a = r.pts[i], b = r.pts[Math.min(i + 1, r.pts.length - 1)], L = (r.cum[i + 1] - r.cum[i]) || 1; return D.geo.lerpPt(a, b, D.clamp((s - r.cum[i]) / L, 0, 1)); }
  const brgAt = (r, s, back, fwd) => D.geo.bearing(atAlong(r, Math.max(0, s - back)), atAlong(r, Math.min(r.len, s + fwd)));
  const turnDelta = (r, s) => { const a = brgAt(r, s, 30, 0), b = brgAt(r, s, 0, 30); return ((b - a + 540) % 360) - 180; };
  function modFor(d) { const a = Math.abs(d), sd = d > 0 ? 'right' : 'left'; return a < 25 ? 'straight' : a < 60 ? 'slight ' + sd : a < 140 ? sd : a < 170 ? 'sharp ' + sd : 'uturn'; }
  const COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];

  // demo region: a maneuver wherever the street name changes along the route
  function stepsFromNames(r) {
    prep(r); const n = r.names || [], out = [];
    out.push({ along: 0, type: 'depart', mod: 'straight', name: n[0] || '', dir: COMPASS[Math.round(brgAt(r, 0, 0, 40) / 45) % 8] });
    for (let i = 1; i < r.pts.length - 1; i++) {
      if (!n[i] || n[i] === n[i - 1]) continue;
      const along = r.cum[i]; if (along < 25 || r.len - along < 25) continue;
      const last = out[out.length - 1]; if (along - last.along < 20 && last.type !== 'depart') { last.name = n[i]; continue; }
      const m = modFor(turnDelta(r, along));
      out.push({ along, type: m === 'straight' ? 'new name' : 'turn', mod: m, name: n[i] });
    }
    out.push({ along: r.len, type: 'arrive', mod: 'straight', name: '' });
    return out;
  }
  // OSRM: maneuvers from the router's own steps; speed limits only if the server returned them
  function fromOSRM(out, rt) {
    prep(out); const leg = rt.legs && rt.legs[0]; const steps = [];
    const k = out.len / (rt.distance || out.len || 1); let acc = 0;
    (leg ? leg.steps : []).forEach(st => {
      const m = st.maneuver || {}, along = acc * k; acc += st.distance || 0;
      if (m.type === 'notification' || m.type === 'exit roundabout' || m.type === 'exit rotary') return;
      if (m.type === 'use lane' && (!m.modifier || m.modifier === 'straight')) return;
      steps.push({ along: m.type === 'arrive' ? out.len : along, type: m.type, mod: m.modifier || 'straight', name: st.name || '', ref: st.ref || '', exit: m.exit, toward: st.destinations || '', dir: m.type === 'depart' && m.bearing_after != null ? COMPASS[Math.round(m.bearing_after / 45) % 8] : '' });
    });
    out.steps = steps;
    const ms = leg && leg.annotation && leg.annotation.maxspeed;
    if (ms && ms.length === out.pts.length - 1) { out.lim = ms.map(x => x && x.speed ? x.speed * (x.unit === 'mph' ? 0.44704 : 1 / 3.6) : null); out.limSrc = 'OpenStreetMap'; }
    return out;
  }

  /* ---------------- words ---------------- */
  const ORD = n => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');
  const sideOf = m => /left/.test(m || '') ? 'left' : /right/.test(m || '') ? 'right' : '';
  const road = st => st.name || st.ref || '';
  function say1(st, destName) {
    const r = road(st), onto = r ? ' onto ' + r : '', sd = sideOf(st.mod), m = st.mod || 'straight';
    switch (st.type) {
      case 'arrive': return 'Arrive at ' + (destName || 'your destination');
      case 'depart': return 'Head ' + (st.dir || 'out') + (r ? ' on ' + r : '');
      case 'roundabout': case 'rotary': return st.exit ? 'At the roundabout, take the ' + ORD(st.exit) + ' exit' + onto : 'Enter the roundabout' + onto;
      case 'roundabout turn': return 'At the roundabout, turn ' + (sd || 'straight') + onto;
      case 'merge': return 'Merge' + (sd ? ' ' + sd : '') + onto;
      case 'on ramp': return 'Take the ramp' + (sd ? ' on the ' + sd : '') + onto;
      case 'off ramp': return 'Take the exit' + (sd ? ' on the ' + sd : '') + (st.toward ? ' toward ' + st.toward : onto);
      case 'fork': return 'Keep ' + (sd || 'straight') + ' at the fork' + onto;
    }
    if (m === 'uturn') return 'Make a U-turn' + onto;
    if (m === 'straight') return (st.type === 'new name' || st.type === 'continue' ? 'Continue' : 'Go straight') + onto;
    if (/^slight/.test(m)) return 'Keep ' + sd + onto;
    if (/^sharp/.test(m)) return 'Make a sharp ' + sd + onto;
    return 'Turn ' + sd + onto;
  }
  const lc = t => t.charAt(0).toLowerCase() + t.slice(1);
  const metric = () => D.S.settings.units === 'metric';
  function distParts(m) {
    if (metric()) return m < 950 ? [String(m < 100 ? Math.max(10, Math.round(m / 10) * 10) : Math.round(m / 50) * 50), 'm'] : [(m / 1000).toFixed(m < 9500 ? 1 : 0), 'km'];
    const mi = m / 1609.344; return mi < 0.1 ? [String(Math.max(50, Math.round(m * 3.28084 / 50) * 50)), 'ft'] : [mi.toFixed(mi < 9.5 ? 1 : 0), 'mi'];
  }
  function spoken(m) {
    if (metric()) return m < 950 ? (m < 100 ? Math.max(10, Math.round(m / 10) * 10) : Math.round(m / 50) * 50) + ' meters' : (m / 1000).toFixed(1).replace(/\.0$/, '') + ' kilometers';
    const mi = m / 1609.344; if (mi < 0.1) return Math.max(50, Math.round(m * 3.28084 / 50) * 50) + ' feet';
    if (Math.abs(mi - .25) < .04) return 'a quarter mile'; if (Math.abs(mi - .5) < .05) return 'half a mile';
    const v = mi.toFixed(1).replace(/\.0$/, ''); return v + (v === '1' ? ' mile' : ' miles');
  }

  /* ---------------- maneuver arrows ---------------- */
  const ANG = { straight: 0, 'slight right': 40, right: 90, 'sharp right': 140, 'slight left': -40, left: -90, 'sharp left': -140 };
  function head(x, y, a) { const r = a * Math.PI / 180, s = Math.sin(r), c = Math.cos(r); return '<path d="M' + (x + s * 11).toFixed(1) + ' ' + (y - c * 11).toFixed(1) + 'L' + (x + c * 8.5).toFixed(1) + ' ' + (y + s * 8.5).toFixed(1) + 'L' + (x - c * 8.5).toFixed(1) + ' ' + (y - s * 8.5).toFixed(1) + 'Z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>'; }
  // turn arrows drawn for right turns; left turns are mirrored. [path, head x, head y, head angle]
  const TURN = { straight: ['M24 44 24 15', 24, 15, 0], 'slight right': ['M19 44 19 31Q19 24 27 16', 27, 16, 45], right: ['M16 44 16 29Q16 20 25 20L31 20', 31, 20, 90], 'sharp right': ['M13 44 13 17Q13 9 20 12L31 25', 31, 25, 138] };
  function arrow(st) {
    const L = 'fill="none" stroke="currentColor" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"';
    let b = '';
    if (!st) return '';
    if (st.type === 'arrive') b = '<path d="M14 44V6" ' + L + '/><path d="M14 7h22l-5 8 5 8H14z" fill="currentColor" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/>';
    else if (st.mod === 'uturn') b = '<path d="M31 44V21a8.5 8.5 0 0 0-17 0v9" ' + L + '/>' + head(14, 30, 180);
    else if (/roundabout|rotary/.test(st.type)) { const a = ANG[st.mod] != null ? ANG[st.mod] : 0, r = a * Math.PI / 180, x = 24 + Math.sin(r) * 9, y = 19 - Math.cos(r) * 9, x2 = 24 + Math.sin(r) * 13, y2 = 19 - Math.cos(r) * 13; b = '<circle cx="24" cy="19" r="9" ' + L + '/><path d="M24 44V28M' + x.toFixed(1) + ' ' + y.toFixed(1) + 'L' + x2.toFixed(1) + ' ' + y2.toFixed(1) + '" ' + L + '/>' + head(x2, y2, a); }
    else {
      let m = st.mod || 'straight'; if (st.type === 'fork' || st.type === 'merge' || st.type === 'on ramp' || st.type === 'off ramp') m = sideOf(m) ? 'slight ' + sideOf(m) : 'straight';
      const T = TURN[m.replace('left', 'right')] || TURN.straight, flip = /left/.test(m);
      const X = x => flip ? 48 - x : x, path = T[0].replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => X(+x) + ' ' + y);
      b = '<path d="' + path + '" ' + L + '/>' + head(X(T[1]), T[2], flip ? -T[3] : T[3]);
    }
    return '<svg viewBox="0 0 48 48" aria-hidden="true">' + b + '</svg>';
  }

  /* ---------------- voice ---------------- */
  const voiceOn = () => D.S.settings.navVoice !== false;
  function speak(t, force) {
    if ((!voiceOn() && !force) || !('speechSynthesis' in window)) return;
    try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'en-US'; u.rate = 1; speechSynthesis.speak(u); } catch (e) { }
  }

  /* ---------------- screen ---------------- */
  const dayNow = () => { const m = D.S.settings.navMap || 'auto'; if (m === 'day') return true; if (m === 'night') return false; const h = new Date().getHours(); return h >= 6 && h < 19; };
  async function open() {
    const r = D.drive.V.route, dest = D.drive.V.dest;
    if (el || !r || !r.pts || r.pts.length < 2) return;
    prep(r); if (!r.steps) r.steps = stepsFromNames(r);
    Object.assign(N, { route: r, dest, i: 0, along: 0, off: 0, rerouting: false, lastRe: 0, said: {}, arrived: false, free: false, lastCall: 0, hdg: null, day: dayNow() });
    if (D.cockpit.isOpen()) D.cockpit.close();
    el = document.createElement('div'); el.className = 'navv' + (N.day ? ' day' : ''); el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Navigation');
    el.innerHTML = '<div class="nvmap" id="nvMap"></div><div class="nvpk" id="nvPk" style="top:' + FY * 100 + '%"><svg viewBox="0 0 48 48"><ellipse cx="24" cy="40" rx="13" ry="4.5" fill="rgba(0,0,0,.28)"/><path d="M24 4 39.5 39 24 31.5 8.5 39Z" fill="#2f7dff" stroke="#fff" stroke-width="3.2" stroke-linejoin="round"/></svg></div>' +
      '<div class="nvb" id="nvB" aria-live="polite"></div>' +
      '<button class="nvv" id="nvV" aria-label="Spoken directions"></button>' +
      '<button class="nvrc" id="nvRc" hidden>' + D.ic('locate') + 'Recenter</button>' +
      '<div class="nvspd" id="nvSpd"><div class="lim" id="nvLim" hidden></div><div class="sp"><b id="nvS">0</b><span>' + D.fmt.su() + '</span></div></div>' +
      '<button class="rbtn nvrep" id="nvRep" aria-label="Report police, crash or hazard">' + D.ic('report') + '</button>' +
      '<div class="nvbar"><button class="nvx" id="nvX" aria-label="Close navigation">' + D.ic('close') + '</button><div class="nveta" id="nvEta"></div><button class="nvo" id="nvO" aria-label="Show the whole route">' + D.ic('route') + '</button></div>';
    document.body.appendChild(el);
    const $ = id => el.querySelector(id);
    $('#nvRep').onclick = () => D.social && D.social.reportSheet();
    $('#nvX').onclick = () => { if (moving()) { D.toast('Available when stopped', 'lock', { ms: 1400 }); return; } close(); };
    $('#nvV').onclick = () => { D.S.settings.navVoice = !voiceOn(); D.save(); voiceBtn(); if (voiceOn()) speak('Spoken directions on'); else try { speechSynthesis.cancel(); } catch (e) { } };
    $('#nvO').onclick = () => { if (N.free) { recenter(); return; } N.free = true; showFree(); M && M.overview(N.route.pts.slice(Math.max(0, N.i)), 70); };
    $('#nvRc').onclick = recenter;
    voiceBtn();
    speak('Starting route to ' + (dest && dest.name ? dest.name : 'your destination'));
    try {
      const f = D.gps.state.last, c = f || r.pts[0];
      M = await D.mapview.create($('#nvMap'), { center: c, zoom: 16.5, theme: N.day ? 'detail' : 'dark', nav: true });
      if (!el) { M.destroy(); M = null; return; }
      M.nav(true, FY);
      if (M.kind === 'gl') { // calmer map while driving: no shop/POI icons; map credit folded into its ⓘ button
        const map = M.map, tidy = () => { try { map.getStyle().layers.forEach(l => { if (/^poi/.test(l.id) || l.type === 'fill-extrusion') map.setLayoutProperty(l.id, 'visibility', 'none'); }); } catch (e) { } };
        map.on('styledata', tidy); tidy();
        map.once('idle', () => { const a = el && el.querySelector('.maplibregl-ctrl-attrib'); if (a) { a.classList.remove('maplibregl-compact-show'); a.removeAttribute('open'); } });
      }
      M.onMove(k => { if (k === 'user' && !N.free) { N.free = true; showFree(); } });
      M.navCam(c, D.geo.bearing(r.pts[0], atAlong(r, 40)), 16.8, 10);
      D.social && D.social.push && D.social.push();
    } catch (e) { D.err('nav map', e); }
    unsub = D.gps.subscribe(onFix); unsubR = D.rec.on(() => paintSpeed());
    tick = setInterval(paintEta, 15000);
    onFix(D.gps.state.last);
  }
  const moving = () => (D.rec.state.spd || 0) > 2.2;
  function close() {
    if (!el) return;
    clearInterval(tick); unsub && unsub(); unsubR && unsubR(); unsub = unsubR = null;
    try { speechSynthesis.cancel(); } catch (e) { }
    if (M) { M.destroy(); M = null; }
    el.remove(); el = null;
  }
  function voiceBtn() { const b = el && el.querySelector('#nvV'); if (!b) return; b.innerHTML = D.ic(voiceOn() ? 'sound' : 'mute'); b.classList.toggle('off', !voiceOn()); b.setAttribute('aria-pressed', voiceOn() ? 'true' : 'false'); }
  function showFree() { el.querySelector('#nvRc').hidden = !N.free; el.querySelector('#nvPk').hidden = N.free; if (M) { M.hideMe = !N.free; const f = D.gps.state.last; if (f) M.setData({ me: { lat: f.lat, lon: f.lon, hdg: N.hdg, acc: f.acc } }); } }
  function recenter() { N.free = false; showFree(); N.lastCall = 0; onFix(D.gps.state.last); }

  function nearest(r, f) {
    const lo = Math.max(0, N.i - 4), hi = Math.min(r.pts.length - 1, N.i + 400);
    let q = D.geo.nearestOnLine(f, r.pts.slice(lo, hi + 1)); q.i += lo; q.along += r.cum[lo];
    if (q.d > 50 && (lo > 0 || hi < r.pts.length - 1)) { const g = D.geo.nearestOnLine(f, r.pts); if (g.d < q.d) q = g; }
    q.i = Math.max(0, q.i - 1); // nearestOnLine reports the segment's end index
    return q;
  }
  function upcoming() { const s = N.route.steps || []; const out = []; for (const st of s) { if (st.type === 'depart') continue; if (st.along > N.along + 4) { out.push(st); if (out.length === 2) break; } } return out; }

  function onFix(f) {
    if (!el || !f || !N.route) return;
    const r = N.route, now = performance.now(), ms = N.lastCall ? D.clamp(now - N.lastCall, 120, 1100) : 600; N.lastCall = now;
    const q = nearest(r, f); N.i = q.i; N.along = q.along;
    const on = q.d < Math.max(30, (f.acc || 10) * 1.2), spd = f.spd || 0;
    const pos = on ? atAlong(r, q.along) : f;
    let hdg = on ? brgAt(r, q.along, 8, 28) : (spd > 1.5 && f.hdg != null ? f.hdg : N.hdg);
    if (hdg == null) hdg = brgAt(r, q.along, 0, 40); N.hdg = hdg;
    // arrival
    const dest = N.dest; if (!N.arrived && ((r.len - q.along < 30 && q.d < 60) || (dest && D.geo.dist(f, dest) < 35))) { N.arrived = true; speak('You have arrived' + (dest && dest.name ? ' at ' + dest.name : '')); }
    // off route → reroute (real routes only; the demo replay always follows its route)
    if (!D.S.demo && !N.arrived) {
      N.off = q.d > Math.max(45, (f.acc || 10) * 1.5) && spd > 2 ? N.off + 1 : 0;
      if (N.off >= 4 && !N.rerouting && Date.now() - N.lastRe > 15000 && dest) reroute(f);
    }
    // map
    if (M) {
      const rem = [pos].concat(r.pts.slice(q.i + 1));
      M.setData({ lines: [{ pts: rem, color: '#2f7dff', w: 11, case: '#1847a8', cw: 5, op: 1 }], pts: dest ? [{ id: 'dest', lat: dest.lat, lon: dest.lon, label: dest.name || '', color: '#ff453a', kind: 'dest' }] : [], me: { lat: f.lat, lon: f.lon, hdg, acc: f.acc } });
      if (!N.free) M.navCam(pos, hdg, 17.4 - D.clamp((spd - 9) / 22, 0, 1) * 1.5, ms);
    }
    paintBanner(); paintSpeed(f); paintEta(); prompts(spd);
  }

  async function reroute(f) {
    N.rerouting = true; paintBanner(); speak('Rerouting');
    try {
      const nr = await D.mapview.route(f, N.dest); prep(nr); if (!nr.steps) nr.steps = stepsFromNames(nr);
      N.route = nr; N.i = 0; N.said = {}; D.drive.V.route = nr; D.rec.state.route = nr;
    } catch (e) { D.toast('Couldn\'t reroute: ' + (e.message || 'routing unavailable'), 'warn'); }
    N.rerouting = false; N.off = 0; N.lastRe = Date.now(); N.lastCall = 0; paintBanner();
  }

  function paintBanner() {
    const b = el && el.querySelector('#nvB'); if (!b) return;
    const demo = D.S.demo ? '<span class="nvdemo">DEMO</span>' : '';
    if (N.rerouting) { b.innerHTML = '<div class="nvm"><div class="nvi spin">' + D.ic('route') + '</div><div class="nvt"><div class="nvs">Rerouting…</div></div>' + demo + '</div>'; return; }
    if (N.arrived) { b.innerHTML = '<div class="nvm"><div class="nvi">' + arrow({ type: 'arrive' }) + '</div><div class="nvt"><b class="nvd">You\'ve arrived</b><div class="nvs">' + esc(N.dest && N.dest.name || '') + '</div></div>' + demo + '</div>'; return; }
    const [a, c] = upcoming(); if (!a) { b.innerHTML = ''; return; }
    const d = a.along - N.along, [v, u] = distParts(d);
    const title = a.type === 'arrive' ? (N.dest && N.dest.name) || 'Destination' : road(a) || say1(a);
    const sub = a.type === 'arrive' ? 'Destination' : road(a) ? say1(Object.assign({}, a, { name: '', ref: '' })) : '';
    let h = '<div class="nvm"><div class="nvi">' + arrow(a) + '</div><div class="nvt"><b class="nvd">' + v + '<small> ' + u + '</small></b><div class="nvs">' + esc(title) + '</div>' + (sub ? '<div class="nvx2">' + esc(sub) + '</div>' : '') + '</div>' + demo + '</div>';
    if (c && c.along - a.along < 400) h += '<div class="nvn"><span>Then</span><i>' + arrow(c) + '</i><b>' + esc(c.type === 'arrive' ? (N.dest && N.dest.name) || 'Destination' : road(c) || say1(c)) + '</b></div>';
    b.innerHTML = h;
    el.style.setProperty('--nvbh', b.offsetHeight + 'px');
  }
  function paintSpeed(f) {
    if (!el) return; f = f || D.gps.state.last;
    const spd = D.rec.state.on ? D.rec.state.spd || 0 : (f && f.spd) || 0, r = N.route;
    el.querySelector('#nvS').textContent = Math.round(D.fmt.spd(spd));
    const lim = r && r.lim ? r.lim[Math.min(N.i, r.lim.length - 1)] : null, L = el.querySelector('#nvLim');
    if (lim) {
      const shown = metric() ? Math.round(lim * 3.6 / 5) * 5 : Math.round(lim * 2.23694 / 5) * 5;
      L.hidden = false; L.className = 'lim ' + (metric() ? 'eu' : 'us'); L.innerHTML = metric() ? '<b>' + shown + '</b>' : '<span>SPEED<br>LIMIT</span><b>' + shown + '</b>';
      L.title = 'Speed limit from ' + (r.limSrc || 'route data') + '. Always obey posted signs.';
      el.querySelector('#nvSpd').classList.toggle('over', spd > lim + (metric() ? 2.2 : 2.24));
    } else { L.hidden = true; el.querySelector('#nvSpd').classList.remove('over'); }
  }
  function paintEta() {
    const e = el && el.querySelector('#nvEta'); if (!e || !N.route) return;
    if (N.arrived) { e.innerHTML = '<button class="btn red sm" id="nvFin">' + D.ic('stop') + 'Finish drive</button>'; e.querySelector('#nvFin').onclick = () => { if (moving()) { D.toast('Available when stopped', 'lock', { ms: 1400 }); return; } D.drive.finish(); }; return; }
    const r = N.route, rem = Math.max(0, r.len - N.along), sec = r.dur * (r.len ? rem / r.len : 0);
    e.innerHTML = '<b>' + D.f2.timeS(new Date(Date.now() + sec * 1000)) + '</b><span>' + D.f2.dur(sec) + ' · ' + distParts(rem).join(' ') + '</span>';
  }
  function prompts(spd) {
    if (N.arrived || N.rerouting) return;
    const [a, c] = upcoming(); if (!a) return;
    const k = N.route.steps.indexOf(a), d = a.along - N.along, v = Math.max(spd, 8);
    const far = D.clamp(v * 35, 400, 2000), near = D.clamp(v * 12, 130, 500), now = D.clamp(v * 3.5, 25, 90);
    const said = N.said[k] || 0, dn = N.dest && N.dest.name;
    const then = c && c.along - a.along < 200 ? ', then ' + lc(say1(c, dn)) : '';
    if (d <= now && said < 3) { N.said[k] = 3; speak(say1(a, dn) + then); }
    else if (d <= near && d > now * 1.5 && said < 2) { N.said[k] = 2; speak('In ' + spoken(d) + ', ' + lc(say1(a, dn)) + then); }
    else if (d <= far && d > near * 1.6 && said < 1) { N.said[k] = 1; speak('In ' + spoken(d) + ', ' + lc(say1(a, dn))); }
  }

  D.on('navOpen', open);
  D.nav = { open, close, isOpen: () => !!el, map: () => M, stepsFromNames, fromOSRM, say1, arrow, _N: N };
})(window.D);
