/* DRIVE — Drive tab: live map, current vehicle, start/stop recording, route planning, weekly summary */
(function (D) {
  'use strict';
  const esc = s => D.esc(s);
  const V = { M: null, built: false, layers: { roads: true, heat: false, places: true, meets: true, drivers: true, reports: true }, route: null, dest: null, open: false, follow: false, mapBusy: false };
  let unsubGps = null, unsubRec = null, roadName = '', lastRev = 0;

  function build() {
    const el = D.$('#scr-drive');
    el.innerHTML = '<div class="mapwrap" id="dmap"></div>' +
      '<div class="mtop"><button class="gpsp" id="gpsP"><i></i><span>GPS off</span></button><span class="grow"></span><span id="demoF"></span></div>' +
      '<button class="livechip" id="liveChip" data-act="netPage"></button>' +
      '<button class="rbtn" id="mcRep" data-act="report" aria-label="Report police, crash or hazard">' + D.ic('report') + '</button>' +
      '<div class="mctl"><button id="mcLoc" aria-label="Show my location">' + D.ic('locate') + '</button><button id="mcN" aria-label="Reset north">' + D.ic('north') + '</button><button id="mcL" aria-label="Map layers">' + D.ic('layers') + '</button></div>' +
      '<div class="drawer" id="drw"><div class="dh" id="drwH"><div class="grab"></div><div id="drwPeek"></div></div><div class="db" id="drwB"></div></div>';
    V.built = true;
    D.$('#gpsP').onclick = () => D.S.demo ? null : locHelp(); D.$('#mcLoc').onclick = locate; D.$('#mcN').onclick = () => V.M && V.M.north(); D.$('#mcL').onclick = layersSheet;
    bindDrawer();
    makeMap();
    unsubGps = D.gps.subscribe(onGps);
    unsubRec = D.rec.on(() => { if (D.curTab === 'drive') { renderDrawer(); refreshLayers(); } });
  }
  async function makeMap() {
    if (V.mapBusy) return; V.mapBusy = true;
    if (V.M) { V.M.destroy(); V.M = null; }
    const host = D.$('#dmap'); host.innerHTML = '';
    const S = D.S; let center, zoom;
    const last = S.trips[0] ? D.geo.decode(S.trips[0].poly).pop() : null;
    if (S.demo) { center = last || D.demo.toLL(19500, 15500); zoom = 12.2; }
    else if (D.gps.state.last) { center = D.gps.state.last; zoom = 14.5; }
    else if (last) { center = last; zoom = 12; }
    try { V.M = await D.mapview.create(host, { center, zoom }); }
    catch (e) { D.err('map create', e); V.M = await D.mapview.create(host, { center, zoom, forceCanvas: true }); }
    V.M.onTap(onTap); V.M.onMove(k => { if (k === 'user') setFollow(false); if (k === 'rotate') { const n = D.$('#mcN svg'); if (n) n.style.transform = 'rotate(' + (-V.M.bearing()) + 'deg)'; } });
    V.mapBusy = false;
    refreshLayers(); onGps(D.gps.state.last, D.gps.state); if (D.social) D.social.push();
    if (!S.demo && S.seen.locOK && D.gps.capability().ok === true) D.gps.startPhone('map');
  }
  function setFollow(on) { V.follow = on; if (V.M) V.M.follow(on, D.rec.state.on); const b = D.$('#mcLoc'); if (b) b.classList.toggle('on', on); }
  function locate() {
    if (D.S.demo) { const me = demoMe(); if (me) V.M.view(me, 14.5); return; }
    const cap = D.gps.capability();
    if (cap.ok !== true && !D.gps.state.last) { infoSheet('Location', cap.why || 'Location is not available.'); D.gps.startPhone('map'); return; }
    D.S.seen.locOK = 1; D.save();
    if (D.gps.state.status === 'denied') return locHelp(true);
    V.wantHelp = true; D.gps.startPhone('map'); setFollow(true);
  }
  /* Location help: shows what Safari actually answered and the setting that fixes it */
  async function locHelp(retry) {
    const sa = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    const s = D.sheet({ title: 'Location', full: true, html: '<div id="lhB"><p class="dim">Checking…</p></div>' });
    const body = s.body.querySelector('#lhB');
    const paint = async (r, busy) => {
      const G = D.gps.state, perm = await D.gps.permState(), e = r && !r.ok ? r : G.err;
      const got = G.status === 'good' || G.status === 'fair' || G.status === 'poor';
      const auto = e && e.code === 1 && e.ms < 600;   // refused without showing a prompt
      const row = (k, v) => '<div class="li"><div class="grow dim">' + k + '</div><div class="v" style="color:var(--ink);text-align:right">' + esc(v) + '</div></div>';
      const step = (n, t, d) => '<div class="li" style="align-items:flex-start"><div class="lic" style="font-weight:700">' + n + '</div><div class="grow"><div class="t">' + t + '</div>' + (d ? '<div class="s" style="margin-top:2px">' + d + '</div>' : '') + '</div></div>';
      let h = '';
      if (got) h += '<div class="note" style="margin-bottom:14px">' + D.ic('check') + '<span>Location is working (±' + Math.round(G.acc) + ' m).</span></div>';
      h += '<div class="kick" style="margin:0 0 6px">WHAT SAFARI REPORTS</div><div class="list">' +
        row('This site\'s permission', { granted: 'Allowed', denied: 'Denied', prompt: 'Ask', unknown: 'Not reported' }[perm] || perm) +
        row('Last answer', busy ? 'Asking…' : got ? 'Position received' : e ? ({ 1: 'Refused', 2: 'No position available', 3: 'Timed out' }[e.code] || 'Error') + (e.code === 1 ? (auto ? ' instantly, no prompt' : ' after the prompt') : '') : 'Not asked yet') +
        row('Opened as', sa ? 'Home Screen app' : 'Safari tab') + '</div>';
      if (!got) {
        h += '<div class="kick" style="margin:20px 0 6px">FIX IT</div><div class="list">';
        let n = 1;
        if (perm === 'denied') h += step(n++, 'Allow this site', 'In Safari on this page, tap the <b>☰</b> (or <b>aA</b>) button in the address bar → <b>Website Settings</b> → <b>Location</b> → <b>Allow</b>.');
        h += step(n++, 'Location Services → Safari Websites', 'Settings → Privacy &amp; Security → Location Services: make sure it\'s <b>on</b>, then tap <b>Safari Websites</b> → <b>While Using the App</b> (not Never, not "Ask Next Time"). Turn on <b>Precise Location</b>.');
        h += step(n++, 'Safari\'s own location setting', 'Settings → Apps → Safari → <b>Location</b> → <b>Allow</b>. (On older iOS: Settings → Safari → Location.)');
        h += step(n++, 'Screen Time restrictions', 'Settings → Screen Time → Content &amp; Privacy Restrictions → <b>Location Services</b> must be <b>Allow Changes</b>, and Safari Websites must not be locked.');
        if (sa) h += step(n++, 'Home Screen app', 'Home Screen apps keep their own permission. If it stays blocked, open the site in Safari, or delete the Home Screen icon and add it again (back up your data first: Profile → Your data).');
        h += step(n++, 'Still refused instantly?', 'Safari can keep a refusal for up to a day. Fully close Safari (swipe it away in the app switcher), reopen this page, and tap Try again.');
        h += '</div>';
      }
      h += '<button class="btn block" id="lhGo" style="margin-top:18px"' + (busy ? ' disabled' : '') + '>' + (busy ? 'Asking for location…' : got ? 'Done' : 'Try again') + '</button><p class="tiny dim3" style="margin:12px 2px 30px">DRIVE only uses your location while it is open, to show you on the map and record drives you start.</p>';
      if (!got && !busy) h += '<button class="btn line block" id="lhCp" style="margin:-18px 0 30px">' + D.ic('copy') + 'Copy these details</button>';
      body.innerHTML = h;
      const cp = body.querySelector('#lhCp');
      if (cp) cp.onclick = () => D.copyText(['DRIVE location check', 'Permission: ' + perm, 'Last answer: ' + (e ? 'code ' + e.code + ' after ' + e.ms + ' ms' + (e.msg ? ' (' + e.msg + ')' : '') : 'not asked yet'), 'Opened as: ' + (sa ? 'Home Screen app' : 'Safari tab'), 'Secure page: ' + (window.isSecureContext ? 'yes' : 'no'), 'Browser: ' + navigator.userAgent].join('\n'));
      body.querySelector('#lhGo').onclick = async () => {
        if (got) { s.close(); return; }
        paint(null, true); const res = await D.gps.probe(); await paint(res);
        if (res.ok) { D.S.seen.locOK = 1; D.save(); D.gps.startPhone('map'); setFollow(true); D.toast('Location on', 'locate'); }
      };
    };
    if (retry) { paint(null, true); const res = await D.gps.probe(); paint(res); if (res.ok) { D.gps.startPhone('map'); setFollow(true); } }
    else paint();
  }
  function demoMe() { const r = D.rec.state; if (r.on && r.L) return r.L; const W = D.world, T = D.S.lastDemoNode != null ? W.nodes[D.S.lastDemoNode] : W.towns[0]; return D.demo.toLL(T.x, T.y); }
  function onGps(f, G) {
    const p = D.$('#gpsP'); if (!p) return;
    const q = D.gps.quality();
    if (G && G.status === 'denied' && V.wantHelp) { V.wantHelp = false; locHelp(); }
    else if (G && G.status !== 'acquiring' && G.status !== 'off') V.wantHelp = false;
    p.className = 'gpsp ' + q.status;
    p.querySelector('span').textContent = q.src === 'demo' && q.status !== 'off' ? 'Demo replay' : q.status === 'good' || q.status === 'fair' || q.status === 'poor' ? q.label + ' · ±' + Math.round(q.acc) + ' m' : q.label;
    if (V.M && f) V.M.setData({ me: { lat: f.lat, lon: f.lon, hdg: f.spd > 1.5 ? (f.hdg != null ? f.hdg : D.rec.state.hdg) : null, acc: f.acc } });
    if (f && D.rec.state.on && Date.now() - lastRev > 20000 && (D.S.demo || D.S.settings.geocode)) { lastRev = Date.now(); D.mapview.reverse(f).then(n => { roadName = n || ''; }).catch(() => { }); }
  }
  function onTap(pt) {
    if (!pt) return;
    if (pt.kind === 'place' || pt.kind === 'meet') placeSheet(pt);
  }
  function refreshLayers() {
    if (!V.M) return;
    const S = D.S, L = V.layers, lines = [], pts = [], heat = [];
    if (L.roads) S.trips.slice(0, 120).forEach(t => lines.push({ pts: D.geo.decode(t.poly), color: S.settings.mapStyle === 'light' ? '#3b82ff' : '#6ea2ff', w: 3, op: .5 }));
    if (L.heat) S.trips.forEach(t => D.geo.decode(t.poly).forEach((p, i) => { if (i % 2 === 0) heat.push({ lat: p.lat, lon: p.lon, w: 1 }); }));
    if (V.route) lines.push({ pts: V.route.pts, color: '#3b82ff', w: 6, op: .95 });
    const R = D.rec.state; if (R.on && R.trail.length > 1) lines.push({ pts: R.trail, color: '#ff453a', w: 5, op: 1 });
    if (L.places) S.places.saved.forEach(p => pts.push({ id: p.id, lat: p.lat, lon: p.lon, label: p.name, color: '#f5f6f8', kind: 'place', ref: p }));
    if (L.meets) S.places.meets.forEach(m => m.lat != null && pts.push({ id: m.id, lat: m.lat, lon: m.lon, label: m.name, color: '#ffb340', kind: 'meet', ref: m }));
    if (V.dest) pts.push({ id: 'dest', lat: V.dest.lat, lon: V.dest.lon, label: V.dest.name, color: '#3b82ff', kind: 'dest' });
    V.M.setData({ lines, pts, heat });
    if (S.demo) { const me = demoMe(); if (me && !R.on) V.M.setData({ me: { lat: me.lat, lon: me.lon, acc: 6 } }); }
  }

  /* ---------- drawer ---------- */
  function bindDrawer() {
    const d = D.$('#drw'), h = D.$('#drwH'); let sy = null, base = 0, dy = 0, t0 = 0;
    h.addEventListener('pointerdown', e => { if (e.target.closest('button,input,a')) return; sy = e.clientY; dy = 0; t0 = Date.now(); d.classList.add('drag'); base = V.open ? 0 : d.getBoundingClientRect().height - parseFloat(getComputedStyle(d).getPropertyValue('--peek')) - D.$('#tabbar').offsetHeight; h.setPointerCapture(e.pointerId); });
    h.addEventListener('pointermove', e => { if (sy == null) return; dy = e.clientY - sy; d.style.transform = 'translateY(' + Math.max(0, base + dy) + 'px)'; });
    const end = () => { if (sy == null) return; d.classList.remove('drag'); d.style.transform = ''; const quick = Date.now() - t0 < 250 && Math.abs(dy) < 6; if (quick) setOpen(!V.open); else if (dy < -40) setOpen(true); else if (dy > 40) setOpen(false); sy = null; };
    h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end);
  }
  function setOpen(o) { V.open = o; const d = D.$('#drw'); d.classList.toggle('open', o); d.classList.toggle('peek', !o); if (o) D.$('#drwB').scrollTop = 0; }
  function measurePeek() { const p = D.$('#drwPeek'); if (!p) return; const h = p.offsetHeight + 26; D.$('#scr-drive').style.setProperty('--peek', h + 'px'); D.$('#drw').style.setProperty('--peek', h + 'px'); }

  function renderDrawer() {
    if (!V.built) return;
    const S = D.S, car = D.st.car(), R = D.rec.state;
    const peek = D.$('#drwPeek'), body = D.$('#drwB');
    D.$('#demoF').innerHTML = S.demo ? '<span class="demo-flag">DEMO DATA</span>' : '';
    if (!car) {
      peek.innerHTML = '<div style="padding:6px 0 14px"><div class="kick">WELCOME TO DRIVE</div><h2 style="margin:4px 0 6px;font:700 24px/1.15 var(--ui);letter-spacing:-.02em">Add the car you drive</h2><p class="dim small" style="margin:0 0 14px">Trips, maintenance and performance results all attach to a real vehicle.</p><button class="btn block startbtn" data-act="addCar">' + D.ic('plus') + 'Add your car</button></div>';
      body.innerHTML = ''; requestAnimationFrame(measurePeek); return;
    }
    if (R.on) return renderLive(peek, body);
    if (V.route) return renderRoute(peek, body);
    const odo = D.st.odometer(car), b = D.st.currentBuild(car); startList();
    peek.innerHTML = '<button class="vrow" data-act="openCar" data-id="' + car.id + '">' + D.ui.carImg({ car, cls: 'thumb' }) + '<div class="grow"><div class="nm">' + esc(D.st.carName(car)) + '</div><div class="s">' + (odo != null ? D.fmt.n(odo) + ' mi · ' : '') + esc(b.name) + (S.cars.length > 1 ? ' · <span style="color:var(--acc)">Switch</span>' : '') + '</div></div>' + D.ic('chev', 'chev') + '</button>' +
      '<div style="display:grid;grid-template-columns:1fr auto;gap:10px"><button class="btn block startbtn" data-act="startDrive"><span class="dot"></span>Start drive</button><button class="btn ghost startbtn" data-act="planRoute" aria-label="Plan a route" style="width:56px;padding:0">' + D.ic('route') + '</button></div>' + (V.gsN ? '<button class="gschip" data-act="gsOpen">' + D.ic('flag') + '<span>Getting started · ' + V.gsN + '</span>' + D.ic('chev', 'chev') + '</button>' : '');
    body.innerHTML = dashboard();
    requestAnimationFrame(measurePeek);
  }
  function dashboard() {
    const S = D.S, wk = D.st.weekTrips(), tw = D.st.totals(wk), first = !S.trips.length;
    let h = '';
    h += startList();
    if (first) {
      h += '<details class="more" style="margin-top:18px"><summary>How recording works</summary><div class="list plain">' +
        li('locate', 'Tap Start drive when you set off', 'DRIVE records with your phone\'s GPS while this screen is open.') +
        li('lock', 'Keep DRIVE on screen', 'iPhone browsers pause GPS when the screen locks or another app is open. Mount the phone; DRIVE asks to keep the screen awake.') +
        li('shield', 'Stays on this device', 'Trips are saved locally. Nothing is shared unless you choose to.') + '</div></details>' +
        (!S.demo ? '<button class="btn line block" style="margin-top:14px" data-act="demoOn">Try it with demo data first</button>' : '');
    } else {
      const days = []; const d0 = new Date(); d0.setHours(0, 0, 0, 0);
      for (let i = 6; i >= 0; i--) { const s = d0.getTime() - i * 864e5, e = s + 864e5; days.push({ l: new Date(s).toLocaleDateString('en-US', { weekday: 'narrow' }), v: S.trips.filter(t => t.t0 >= s && t.t0 < e).reduce((a, t) => a + t.dist, 0) }); }
      const mx = Math.max(1, ...days.map(x => x.v));
      h += '<div class="sec" style="margin-top:20px"><div class="sech"><h2>This week</h2><button class="lnk" data-act="allTrips">History</button></div>' + D.ui.streakCard(D.ach.streak(), true) + '<div class="stats" style="--n:3"><div><b>' + D.fmt.dist(tw.dist) + '<small>' + D.fmt.du() + '</small></b><span>Driven</span></div><div><b>' + wk.length + '</b><span>Drives</span></div><div><b>' + D.fmt.dist(tw.newDist) + '<small>' + D.fmt.du() + '</small></b><span>New roads</span></div></div>' +
        '<div class="wk" style="margin-top:16px">' + days.map((x, i) => '<div><i class="' + (i === 6 ? 'on' : '') + '" style="height:' + Math.max(4, x.v / mx * 46) + 'px"></i><span>' + x.l + '</span></div>').join('') + '</div></div>';
      const t = S.trips[0];
      h += '<div class="sec"><div class="sech"><h2>Last drive</h2></div>' + tripRow(t) + '</div>';
    }
    // coming up
    const up = comingUp();
    if (up.length) h += '<div class="sec"><div class="sech"><h2>Coming up</h2></div><div class="list">' + up.slice(0, 2).join('') + '</div></div>';
    if (S.places.saved.length) h += '<div class="sec"><div class="sech"><h2>Saved places</h2></div><div class="list">' + S.places.saved.slice(0, 3).map(p => '<button class="li" data-act="goPlace" data-id="' + p.id + '"><div class="lic">' + D.ic('pin') + '</div><div class="grow"><div class="t">' + esc(p.name) + '</div></div>' + D.ic('chev', 'chev') + '</button>').join('') + '</div></div>';
    return h;
  }
  // getting started: four steps, ticked off from real data; hidden in demo mode, once done, or when dismissed
  function startList() {
    const S = D.S; V.gsN = ''; if (S.demo || S.seen.gsHide) return '';
    const pr = S.profile, steps = [
      ['car', 'Add your car', 'Pick it from the database', !!S.cars.length, 'goAddCar'],
      ['locate', 'Allow location', 'So DRIVE can record your drives', !!S.seen.gotFix, 'gsLoc'],
      ['drive', 'Record your first drive', 'Half a mile or more starts your streak', S.trips.some(t => !t.demo), 'startDrive'],
      ['user', 'Set up your profile', 'Name and photo, for friends and share cards', !!(pr.name && pr.photo), 'gsProfile']];
    const n = steps.filter(x => x[3]).length; if (n === steps.length) return ''; V.gsN = n + ' of ' + steps.length;
    return '<div class="sec gs" style="margin-top:20px"><div class="sech"><h2>Getting started</h2><span class="dim small">' + n + ' of ' + steps.length + '</span></div><div class="bar" style="margin:0 0 10px"><i style="width:' + n / steps.length * 100 + '%"></i></div><div class="list">' +
      steps.map(([i, t, sub, done, act]) => done ? '<div class="li gsd"><div class="lic ok">' + D.ic('check') + '</div><div class="grow"><div class="t">' + t + '</div></div></div>' : '<button class="li" data-act="' + act + '"><div class="lic">' + D.ic(i) + '</div><div class="grow"><div class="t">' + t + '</div><div class="s">' + sub + '</div></div>' + D.ic('chev', 'chev') + '</button>').join('') +
      '</div><button class="lnk small" data-act="gsHide" style="margin:10px 2px 0;color:var(--ink3)">Hide this list</button></div>';
  }
  function comingUp() {
    const S = D.S, out = [], now = Date.now();
    S.cars.forEach(c => (c.maint || []).filter(m => !m.done).forEach(m => {
      const odo = D.st.odometer(c); const byDate = m.due ? new Date(m.due).getTime() - now : null, byMi = m.dueOdo && odo != null ? m.dueOdo - odo : null;
      if ((byDate != null && byDate < 60 * 864e5) || (byMi != null && byMi < 1500)) out.push('<button class="li" data-act="openCar" data-id="' + c.id + '"><div class="lic">' + D.ic('wrench') + '</div><div class="grow"><div class="t">' + esc(m.type) + '</div><div class="s">' + esc(D.st.carName(c, true)) + ' · ' + [byDate != null ? (byDate < 0 ? 'overdue' : 'in ' + Math.ceil(byDate / 864e5) + ' days') : '', byMi != null ? (byMi < 0 ? D.fmt.n(-byMi) + ' mi overdue' : 'in ' + D.fmt.n(byMi) + ' mi') : ''].filter(Boolean).join(' · ') + '</div></div>' + D.ic('chev', 'chev') + '</button>');
    }));
    S.places.meets.filter(m => m.when > now && m.when - now < 14 * 864e5).forEach(m => out.push('<button class="li" data-act="goCommunity" data-k="meets"><div class="lic">' + D.ic('calendar') + '</div><div class="grow"><div class="t">' + esc(m.name) + '</div><div class="s">' + D.f2.dayS(m.when) + ' · ' + D.f2.timeS(m.when) + (m.where ? ' · ' + esc(m.where) : '') + '</div></div>' + D.ic('chev', 'chev') + '</button>'));
    S.convoys.filter(c => c.when && c.when > now).forEach(c => out.push('<button class="li" data-act="openConvoy" data-id="' + c.id + '"><div class="lic">' + D.ic('convoy') + '</div><div class="grow"><div class="t">' + esc(c.name) + '</div><div class="s">Convoy · ' + D.f2.dayS(c.when) + ' · ' + D.f2.timeS(c.when) + '</div></div>' + D.ic('chev', 'chev') + '</button>'));
    return out.slice(0, 5);
  }
  const li = (icn, t, s, act) => '<' + (act ? 'button data-act="' + act + '"' : 'div') + ' class="li"><div class="lic">' + D.ic(icn) + '</div><div class="grow"><div class="t">' + t + '</div>' + (s ? '<div class="s">' + s + '</div>' : '') + '</div>' + (act ? D.ic('chev', 'chev') : '') + '</' + (act ? 'button' : 'div') + '>';
  function tripRow(t) {
    if (!t) return '';
    const car = D.st.car(t.car);
    return '<button class="tripc" data-act="openTrip" data-id="' + t.id + '"><div class="map">' + D.ui.routeSVG(t.poly, { w: 84, h: 64 }) + '</div><div class="grow"><div class="t">' + esc(t.name) + '</div><div class="s">' + D.f2.dayS(t.t0) + ' · ' + D.fmt.dist(t.dist) + ' ' + D.fmt.du() + ' · ' + D.f2.dur(t.moving) + (car ? ' · ' + esc(D.st.carName(car, true)) : '') + '</div>' + (t.interrupted ? '<div class="s" style="color:var(--amber)">GPS interrupted during this drive</div>' : '') + '</div>' + D.ic('chev', 'chev') + '</button>';
  }

  /* ---------- live recording ---------- */
  function renderLive(peek, body) {
    const s = D.rec.stats(); if (!s) return; const R = D.rec.state;
    const paused = s.state !== 'recording';
    peek.innerHTML = '<div class="live" style="padding:4px 0 12px"><div class="row sb"><div class="st ' + (paused ? 'paused' : '') + '"><i></i>' + (s.state === 'autopaused' ? 'Auto-paused · stopped' : s.state === 'paused' ? 'Paused' : 'Recording') + (D.rec.state.demo ? ' · demo replay' : '') + '</div><span class="num dim small">' + D.f2.clock(s.elapsed) + '</span></div>' +
      '<div class="stats" style="--n:3"><div><b>' + D.fmt.dist(s.dist, 2) + '<small>' + D.fmt.du() + '</small></b><span>Distance</span></div><div><b>' + Math.round(D.fmt.spd(s.spd)) + '<small>' + D.fmt.su() + '</small></b><span>GPS speed</span></div><div><b>' + D.f2.dur(s.moving) + '</b><span>Moving</span></div></div>' +
      '<div style="display:grid;grid-template-columns:auto 1fr auto;gap:10px;margin-top:4px"><button class="btn ghost" data-act="recPause" style="width:56px;padding:0" aria-label="' + (s.state === 'paused' ? 'Resume' : 'Pause') + '">' + D.ic(s.state === 'paused' ? 'play' : 'pause') + '</button>' + (V.route ? '<button class="btn acc" data-act="navOpen">' + D.ic('route') + 'Navigation</button>' : '<button class="btn acc" data-act="cockpit">' + D.ic('gauge') + 'Drive mode</button>') + '<button class="btn red hold" id="finBtn" style="padding:0 18px">' + D.ic('stop') + 'Finish<i class="fill"></i></button></div></div>';
    bindHold(D.$('#finBtn'), finishDrive);
    body.innerHTML = '<div class="sec" style="margin-top:14px"><div class="stats" style="--n:3"><div><b>' + (s.avg ? Math.round(D.fmt.spd(s.avg)) : '—') + '<small>' + D.fmt.su() + '</small></b><span>Avg moving</span></div><div><b>' + D.fmt.dist(s.newDist, 1) + '<small>' + D.fmt.du() + '</small></b><span>New roads</span></div><div><b>' + D.f2.elevS(s.gain) + '</b><span>Climbed</span></div></div></div>' +
      (R.fixes >= 8 && R.rej.acc / R.fixes > .6 ? '<div class="sec"><div class="note warn">' + D.ic('warn') + '<span><b>Location is only approximate (±' + Math.round(D.gps.state.acc || 0) + ' m).</b> DRIVE skips readings less precise than ±50 m, so distance and speed are not updating. Computers have no GPS and guess location from Wi-Fi; inside buildings phones do the same. For real drives use your phone with a clear view of the sky.</span></div></div>' : '') +
      '<div class="sec"><div class="note">' + D.ic('info') + '<span>Hold <b>Finish</b> to end the drive. Keep DRIVE on screen: iPhone browsers can pause GPS in the background. ' + (s.gaps || s.rej ? 'Filtered so far: ' + s.rej + ' unreliable fixes, ' + s.gaps + ' signal gaps.' : '') + '</span></div></div>';
    requestAnimationFrame(measurePeek);
    if (D.cockpit.isOpen()) D.cockpit.update();
  }
  function bindHold(btn, fn) {
    if (!btn) return; let t = null; const f = btn.querySelector('.fill');
    const down = e => { e.preventDefault(); f.style.transition = 'transform .9s linear'; f.style.transform = 'scaleX(1)'; t = setTimeout(() => { t = null; D.haptic('heavy'); fn(); }, 900); };
    const up = () => { if (t) { clearTimeout(t); t = null; D.toast('Hold to finish', 'stop', { ms: 1400 }); } f.style.transition = 'transform .2s'; f.style.transform = 'scaleX(0)'; };
    btn.addEventListener('pointerdown', down); btn.addEventListener('pointerup', up); btn.addEventListener('pointerleave', up); btn.addEventListener('pointercancel', up);
  }
  function startDrive() {
    const S = D.S; if (!D.st.car()) { D.go('garage'); return; }
    if (D.rec.state.on) return;
    if (S.demo) {
      const L = D.demo.liveLog(V.dest && V.dest.node != null ? V.dest.node : null); if (!L) { D.toast('Demo route unavailable', 'warn'); return; }
      D.rec.start({ demo: true, dest: V.dest, route: V.route, convoy: V.convoy });
      D.gps.startReplay(L.log, 6, () => { if (D.rec.state.on) { D.toast('Demo drive reached its end', 'flag'); finishDrive(); } });
      afterStart(); return;
    }
    const cap = D.gps.capability();
    if (cap.ok !== true) {
      const s = D.sheet({ title: 'GPS isn\'t available here', html: '<p class="dim" style="margin-top:0">' + esc(cap.why) + '</p><div class="note" style="margin:14px 0">' + D.ic('info') + '<span>To record real drives, open DRIVE from its hosted web address in Safari, then add it to your Home Screen. Demo mode replays sample GPS trips so you can try everything indoors.</span></div><div class="g2"><button class="btn ghost" id="gTry">Try anyway</button><button class="btn" id="gDemo">Use demo mode</button></div>' });
      s.body.querySelector('#gTry').onclick = () => { s.close(); realStart(); };
      s.body.querySelector('#gDemo').onclick = () => { s.close(); D.setDemo(true); };
      return;
    }
    if (!S.seen.recIntro) {
      const s = D.sheet({ title: 'Before you go', html: '<div class="list plain">' + li('locate', 'GPS while DRIVE is open', 'Location, speed, heading and altitude are recorded about once a second.') + li('lock', 'Keep the screen on', 'Safari pauses GPS when the phone locks or you switch apps. DRIVE keeps the screen awake where supported.') + li('shield', 'Private by default', 'Trips stay on this phone. Set a home zone in Privacy to hide where drives start and end on anything you share.') + '</div><button class="btn block startbtn" id="rGo" style="margin-top:16px"><span class="dot"></span>Start recording</button><p class="tiny dim3" style="text-align:center;margin:10px 0 0">Never interact with your phone while the car is moving.</p>' });
      s.body.querySelector('#rGo').onclick = () => { S.seen.recIntro = 1; D.save(); s.close(); realStart(); };
      return;
    }
    realStart();
  }
  function realStart() {
    D.S.seen.locOK = 1;
    D.rec.start({ dest: V.dest, route: V.route, convoy: V.convoy });
    afterStart();
    // if permission fails, end cleanly with an explanation
    const off = D.gps.subscribe((f, G) => { if (G.status === 'denied' || G.status === 'unavailable') { off(); if (D.rec.state.on && !D.rec.state.fixes) { D.rec.finish(true); D.cockpit.close(); renderDrawer(); if (G.status === 'denied') locHelp(); else infoSheet('Location unavailable', G.msg); } } if (f) off(); });
  }
  function afterStart() { D.haptic('success'); setOpen(false); setFollow(true); renderDrawer(); refreshLayers(); D.refreshTabbar(); if (V.route && D.nav) D.nav.open(); else if (D.S.settings.autoCockpit) D.cockpit.open(); }
  function finishDrive() {
    const t = D.rec.finish(); D.cockpit.close(); D.nav && D.nav.close(); setFollow(false);
    V.route = null; V.dest = null; V.convoy = null; renderDrawer(); refreshLayers(); D.refreshTabbar();
    if (t) { D.toast('Drive saved', 'check'); D.trips.open(t.id); }
    else D.toast('Drive was too short to save', 'info');
  }

  /* ---------- route planning ---------- */
  function planRoute() {
    const s = D.sheet({ title: 'Where to?', full: true, html: '<div class="search"><span>' + D.ic('search') + '</span><input class="inp" id="rq" placeholder="' + (D.S.demo ? 'Search the demo region' : 'Search places') + '" autocomplete="off" enterkeyhint="search"></div><div id="rres" style="margin-top:12px"></div>' });
    const inp = s.body.querySelector('#rq'), out = s.body.querySelector('#rres');
    const saved = () => { const L = D.S.places.saved; out.innerHTML = L.length ? '<div class="kick" style="margin:6px 0 8px">SAVED</div><div class="list">' + L.map(p => '<button class="li" data-i="' + p.id + '"><div class="lic">' + D.ic('pin') + '</div><div class="grow"><div class="t">' + esc(p.name) + '</div></div></button>').join('') + '</div>' : '<p class="dim small">' + (D.S.demo ? 'Try “Calder”, “Halden” or “Point”.' : 'Search uses the Photon geocoder (OpenStreetMap data). It needs the hosted version of DRIVE.') + '</p>'; out.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { const p = L.find(x => x.id === b.dataset.i); s.close(); preview(p); }); };
    saved();
    let tm = 0;
    inp.oninput = () => { clearTimeout(tm); const q = inp.value.trim(); if (q.length < 2) { saved(); return; } out.innerHTML = '<div class="skel" style="height:54px;margin-bottom:8px"></div><div class="skel" style="height:54px"></div>'; tm = setTimeout(async () => {
      try { const near = D.gps.state.last || (V.M && V.M.center()); const r = await D.mapview.search(q, near); out.innerHTML = r.length ? '<div class="list">' + r.map((x, i) => '<button class="li" data-k="' + i + '"><div class="lic">' + D.ic('pin') + '</div><div class="grow"><div class="t">' + esc(x.name) + '</div><div class="s">' + esc(x.sub || '') + '</div></div></button>').join('') + '</div>' : '<p class="dim">No results.</p>'; out.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { s.close(); preview(r[+b.dataset.k]); }); }
      catch (e) { out.innerHTML = '<div class="note warn">' + D.ic('warn') + '<span>Search is unavailable here (' + esc(e.message || 'network blocked') + '). It works in the hosted version.</span></div>'; }
    }, 350); };
    setTimeout(() => inp.focus(), 350);
  }
  async function preview(p) {
    V.dest = p; D.go('drive');
    const from = D.S.demo ? demoMe() : D.gps.state.last;
    if (!from) { V.route = null; renderDrawer(); refreshLayers(); V.M && V.M.view(p, 14); D.toast('Turn on location to plan a route from here', 'locate'); return; }
    try { V.route = await D.mapview.route(from, p); }
    catch (e) { V.route = null; D.toast('Routing unavailable: ' + esc(e.message || ''), 'warn'); }
    renderDrawer(); refreshLayers();
    if (V.M) V.M.fit(V.route ? V.route.pts : [from, p], 80);
  }
  function renderRoute(peek, body) {
    const r = V.route, p = V.dest;
    const eta = r ? new Date(Date.now() + r.dur * 1000) : null;
    peek.innerHTML = '<div style="padding:4px 0 12px"><div class="row sb"><div class="grow"><div class="kick">ROUTE</div><div style="font:700 21px/1.2 var(--ui);letter-spacing:-.01em;margin-top:2px">' + esc(p.name) + '</div></div><button class="ibtn sm" data-act="clearRoute" aria-label="Clear route">' + D.ic('close') + '</button></div>' +
      (r ? '<div class="stats" style="--n:3;margin:14px 0"><div><b>' + D.f2.dur(r.dur) + '</b><span>Est. time</span></div><div><b>' + D.fmt.dist(r.dist) + '<small>' + D.fmt.du() + '</small></b><span>Distance</span></div><div><b>' + D.f2.timeS(eta) + '</b><span>Arrive</span></div></div>' : '<p class="dim small">No route line available.</p>') +
      '<div style="display:grid;grid-template-columns:1fr auto;gap:10px"><button class="btn block startbtn" data-act="startDrive">' + (r ? D.ic('route') + 'Start navigation' : '<span class="dot"></span>Start drive') + '</button><button class="btn ghost startbtn" data-act="savePlace" style="width:56px;padding:0" aria-label="Save place">' + D.ic('bookmark') + '</button></div></div>';
    body.innerHTML = r ? '<p class="tiny dim3" style="margin-top:14px">Route: ' + esc(r.src) + '. Turn-by-turn directions and spoken prompts come from this route. There is no live traffic, so times assume typical speeds. Starting navigation also records the drive.</p>' : '';
    requestAnimationFrame(measurePeek);
  }

  /* ---------- sheets ---------- */
  function layersSheet() {
    const L = V.layers, S = D.S;
    const s = D.sheet({ title: 'Map' });
    const draw = () => {
      s.set('<div class="kick" style="margin-bottom:8px">STYLE</div><div class="seg" style="margin-bottom:8px">' + [['auto', 'Auto'], ['dark', 'Dark'], ['light', 'Light'], ['detail', 'Detailed']].map(([k, n]) => '<button class="' + (S.settings.mapStyle === k ? 'on' : '') + '" data-ms="' + k + '">' + n + '</button>').join('') + '</div><p class="tiny dim3" style="margin:0 0 18px">Satellite imagery needs a licensed imagery provider and is not included yet.</p>' +
        '<div class="kick" style="margin-bottom:4px">LAYERS</div><div class="list plain">' + [['drivers', 'Drivers', 'Other DRIVE drivers who share their position'], ['reports', 'Road reports', 'Police, crashes, hazards, traffic and more'], ['roads', 'My recorded roads', 'Every road you have driven with DRIVE'], ['heat', 'Exploration heatmap', 'Where you drive most'], ['places', 'Saved places', ''], ['meets', 'My car meets', 'Meets you have added']].map(([k, n, d]) => '<div class="li"><div class="grow"><div class="t">' + n + '</div>' + (d ? '<div class="s">' + d + '</div>' : '') + '</div>' + D.ui.toggle(L[k], 'data-l="' + k + '"') + '</div>').join('') +
        '</div><button class="btn ghost block" data-act="netPage" style="margin-top:12px">' + D.ic('users') + 'Live map &amp; sharing settings</button>' +
        (V.M ? '<p class="tiny dim3" style="margin-top:14px">' + esc(V.M.attribution || '') + '</p>' : ''));
      s.body.querySelectorAll('[data-ms]').forEach(b => b.onclick = () => { S.settings.mapStyle = b.dataset.ms; D.save(); V.M && V.M.setTheme(); draw(); });
      s.body.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { L[b.dataset.l] = !L[b.dataset.l]; refreshLayers(); D.social && D.social.push(); draw(); });
    };
    draw();
  }
  function placeSheet(pt) {
    const r = pt.ref || {};
    const s = D.sheet({ title: esc(pt.label || 'Place'), html: (pt.kind === 'meet' && r.when ? '<p class="dim" style="margin-top:0">' + D.f2.dayS(r.when) + ' · ' + D.f2.timeS(r.when) + (r.where ? ' · ' + esc(r.where) : '') + '</p>' : '') + '<div class="g2"><button class="btn" id="plGo">' + D.ic('route') + 'Route here</button><button class="btn ghost" id="plRm">' + D.ic('trash') + 'Remove</button></div>' });
    s.body.querySelector('#plGo').onclick = () => { s.close(); preview({ name: pt.label, lat: pt.lat, lon: pt.lon }); };
    s.body.querySelector('#plRm').onclick = () => { if (pt.kind === 'meet') D.S.places.meets = D.S.places.meets.filter(m => m.id !== r.id); else D.S.places.saved = D.S.places.saved.filter(m => m.id !== r.id); D.save(); s.close(); refreshLayers(); renderDrawer(); };
  }
  function infoSheet(t, msg) { D.sheet({ title: esc(t), html: '<p class="dim" style="margin-top:0">' + esc(msg) + '</p>' }); }

  D.on('startDrive', startDrive);
  D.on('planRoute', planRoute);
  D.on('clearRoute', () => { V.route = null; V.dest = null; renderDrawer(); refreshLayers(); });
  D.on('savePlace', () => { const p = V.dest; if (!p) return; if (!D.S.places.saved.some(x => x.name === p.name)) { D.S.places.saved.push({ id: D.uid(), name: p.name, lat: p.lat, lon: p.lon, node: p.node }); D.save(); D.toast('Place saved', 'bookmark'); } refreshLayers(); });
  D.on('goPlace', t => { const p = D.S.places.saved.find(x => x.id === t.dataset.id); if (p) preview(p); });
  D.on('recPause', () => { D.rec.pause(); renderDrawer(); });
  D.on('demoOn', () => D.setDemo(true));
  D.on('gsLoc', () => locHelp());
  D.on('gsOpen', () => setOpen(true));
  D.on('gsHide', () => { D.S.seen.gsHide = 1; D.save(); renderDrawer(); });
  D.on('gsProfile', () => { D.go('profile'); setTimeout(() => { const b = D.$('#ppEdit'); b && b.click(); }, 60); });

  D.drive = {
    show() { if (!V.built) build(); renderDrawer(); setOpen(V.open); setTimeout(() => { V.M && V.M.resize(); measurePeek(); }, 60); },
    rebuild() { V.route = null; V.dest = null; if (V.built) { makeMap(); renderDrawer(); } },
    refresh() { if (V.built) { renderDrawer(); refreshLayers(); } },
    finish: finishDrive, preview,
    startConvoy(c) {
      V.convoy = { id: c.id, name: c.name };
      if (c.destP && c.destP.lat != null) V.dest = c.destP;
      else if (D.S.demo && c.dest) { const t = D.world.towns.find(x => x.name === c.dest); if (t) V.dest = Object.assign({ name: t.name, node: t.id }, D.demo.toLL(t.x, t.y)); }
      setTimeout(startDrive, 50);
    }, roadName: () => roadName, V, tripRow
  };
})(window.D);
