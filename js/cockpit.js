/* DRIVE — Drive mode: a passive, glanceable display. No controls while moving; telemetry only from real sources. */
(function (D) {
  'use strict';
  let el = null, M = null, tick = 0, unsub = null, unsubR = null;
  const THEMES = [['graphite', 'Graphite'], ['ice', 'Ice'], ['ember', 'Ember'], ['minimal', 'Minimal']];
  const TELE = ['RPM', 'Gear', 'Coolant', 'Oil temp', 'Boost', 'Throttle', 'Battery', 'Fuel'];

  async function open() {
    if (el) return;
    const th = D.S.settings.cockpit || 'graphite';
    el = document.createElement('div'); el.className = 'cockpit t-' + th; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Drive mode');
    el.innerHTML = '<div class="cbar"><button class="ibtn sm" id="ckX" aria-label="Exit drive mode">' + D.ic('down') + '</button><span id="ckRec"></span><span class="grow"></span><span id="ckQ"></span><span class="num" id="ckClock"></span><button class="ibtn sm" id="ckT" aria-label="Display theme">' + D.ic('paint') + '</button></div>' +
      '<div class="cmain' + (th === 'minimal' ? ' minimal' : '') + '"><div class="clus"><div class="side"><div><b id="ckDist">—</b><span>DISTANCE</span></div><div><b id="ckTime">—</b><span>MOVING</span></div></div><div class="spd"><b id="ckSpd">0</b><span>' + D.fmt.su().toUpperCase() + ' · GPS</span></div><div class="side r"><div><b id="ckHdg">—</b><span>HEADING</span></div><div><b id="ckAlt">—</b><span>ALTITUDE</span></div></div></div>' +
      '<div class="cmap"><div id="ckMap" style="position:absolute;inset:0"></div><div class="road"><div class="rn" id="ckRoad"></div><div class="eta" id="ckEta"></div></div></div></div>' +
      '<div><div class="row" style="margin-bottom:10px;gap:12px">' + D.ui.carImg({ car: D.st.car(), cls: 'thumb', label: false }) + '<div class="grow"><div style="font-weight:650;font-size:14px" id="ckCar"></div><div class="tiny" style="color:rgba(255,255,255,.5)" id="ckBuild"></div></div></div>' +
      '<div class="tele">' + TELE.map(t => '<div>' + t.toUpperCase() + '<b>—</b></div>').join('') + '</div><div class="telen">' + D.ic('info') + '<span>No vehicle data source connected. Engine values appear only from a supported OBD-II adapter.</span></div>' +
      '<div class="lockmsg" id="ckLock"></div></div>';
    document.body.appendChild(el);
    const car = D.st.car();
    el.querySelector('#ckCar').textContent = car ? D.st.carName(car) : '';
    el.querySelector('#ckBuild').textContent = car ? D.st.currentBuild(car).name + ' build' : '';
    el.insertAdjacentHTML('beforeend', '<button class="rbtn ckr" id="ckRep" aria-label="Report police, crash or hazard">' + D.ic('report') + '</button>'); el.querySelector('#ckRep').onclick = () => D.social && D.social.reportSheet();
    el.querySelector('#ckX').onclick = () => { if (moving()) { D.toast('Available when stopped', 'lock', { ms: 1400 }); return; } close(); };
    el.querySelector('#ckT').onclick = () => { if (moving()) { D.toast('Available when stopped', 'lock', { ms: 1400 }); return; } const i = THEMES.findIndex(t => t[0] === D.S.settings.cockpit); D.S.settings.cockpit = THEMES[(i + 1) % THEMES.length][0]; D.save(); close(); open(); };
    try { if (D.S.settings.cockpit !== 'minimal') { M = await D.mapview.create(el.querySelector('#ckMap'), { center: D.gps.state.last || D.rec.state.L, zoom: 15.5, interactive: false }); M.follow(true, true); } } catch (e) { D.err('cockpit map', e); }
    unsub = D.gps.subscribe(update); unsubR = D.rec.on(update);
    tick = setInterval(update, 1000);
    update();
    try { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('any').catch(() => { }); } catch (e) { }
  }
  const moving = () => (D.rec.state.spd || 0) > 2.2;
  function close() {
    if (!el) return;
    clearInterval(tick); unsub && unsub(); unsubR && unsubR(); unsub = unsubR = null;
    if (M) { M.destroy(); M = null; }
    el.remove(); el = null;
  }
  function update() {
    if (!el) return;
    const s = D.rec.stats(), f = D.gps.state.last, q = D.gps.quality();
    const $ = id => el.querySelector(id);
    $('#ckClock').textContent = new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    $('#ckQ').innerHTML = '<span class="gpsp ' + q.status + '" style="position:static;height:26px"><i></i><span>' + (D.rec.state.demo ? 'Demo replay' : q.label) + '</span></span>';
    $('#ckRec').innerHTML = s ? (s.state === 'recording' ? '<span style="color:var(--red)">● REC</span>' : '<span style="color:var(--amber)">❚❚ ' + (s.state === 'autopaused' ? 'AUTO-PAUSED' : 'PAUSED') + '</span>') : '';
    const spd = s ? s.spd : (f && f.spd) || 0;
    $('#ckSpd').textContent = Math.round(D.fmt.spd(spd || 0));
    $('#ckDist').innerHTML = s ? D.fmt.dist(s.dist, 1) + '<small style="font-size:13px;opacity:.6"> ' + D.fmt.du() + '</small>' : '—';
    $('#ckTime').textContent = s ? D.f2.clock(s.moving) : '—';
    const h = s && s.hdg != null ? s.hdg : null;
    $('#ckHdg').textContent = h != null ? D.geo.cardinal(h) + ' ' + Math.round(h) + '°' : '—';
    $('#ckAlt').textContent = f && f.alt != null ? D.f2.elevS(f.alt) : '—';
    $('#ckRoad').textContent = D.drive.roadName() || '';
    const dest = D.rec.state.dest;
    if (dest && f) { const rem = D.geo.dist(f, dest); const v = s && s.avg > 3 ? s.avg : 13; $('#ckEta').innerHTML = esc(dest.name) + '<br><b>' + D.fmt.dist(rem, 1) + ' ' + D.fmt.du() + '</b> · ETA ' + D.f2.timeS(Date.now() + rem * 1.3 / v * 1000) + '<br><span style="font-size:10.5px;opacity:.6">straight-line estimate</span>'; }
    else $('#ckEta').textContent = '';
    $('#ckLock').textContent = moving() ? 'Controls are locked while the vehicle is moving.' : '';
    if (M && f) { M.setData({ me: { lat: f.lat, lon: f.lon, hdg: h, acc: f.acc }, lines: D.rec.state.trail.length > 1 ? [{ pts: D.rec.state.trail, color: '#ff453a', w: 5, op: 1 }].concat(D.drive.V.route ? [{ pts: D.drive.V.route.pts, color: '#3b82ff', w: 6, op: .9 }] : []) : [] }); }
  }
  const esc = s => D.esc(s);
  D.on('cockpit', open);
  D.cockpit = { open, close, update, isOpen: () => !!el, THEMES, map: () => M };
})(window.D);
