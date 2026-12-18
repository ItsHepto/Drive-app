/* DRIVE — location sources (phone GPS, demo replay) and the passive trip recorder.
 * Every fix is normalised to { lat, lon, acc, alt, altAcc, spd, hdg, t, src }.
 * spd is m/s from the device (Doppler) when provided, else null. t is ms epoch of the measurement.
 */
(function (D) {
  'use strict';
  const subs = new Set();
  const G = { status: 'off', msg: '', last: null, hz: 0, acc: null, src: null, watchId: null, replay: null, dts: [], need: new Set() };

  function capability() {
    if (!('geolocation' in navigator)) return { ok: false, why: 'This browser has no location support.' };
    if (window.self !== window.top) return { ok: 'maybe', why: 'DRIVE is running inside an embedded preview (such as the Claude viewer). Location is usually blocked there. Open the hosted version to record real drives.' };
    if (!window.isSecureContext) return { ok: false, why: 'Location needs a secure (https) page.' };
    return { ok: true, why: '' };
  }
  function emit() { subs.forEach(fn => { try { fn(G.last, G); } catch (e) { D.err('gps sub', e); } }); }
  function onFix(f) {
    if (G.last) { const dt = f.t - G.last.t; if (dt > 0) { G.dts.push(dt); if (G.dts.length > 12) G.dts.shift(); } }
    const sorted = G.dts.slice().sort((a, b) => a - b); const med = sorted[sorted.length >> 1];
    G.hz = med ? 1000 / med : 0; G.acc = f.acc;
    G.status = f.acc <= 10 ? 'good' : f.acc <= 25 ? 'fair' : 'poor'; G.msg = '';
    G.last = f; emit();
  }
  function fromPosition(p) {
    const c = p.coords;
    return { lat: c.latitude, lon: c.longitude, acc: c.accuracy, alt: c.altitude, altAcc: c.altitudeAccuracy, spd: (c.speed == null || isNaN(c.speed) || c.speed < 0) ? null : c.speed, hdg: (c.heading == null || isNaN(c.heading)) ? null : c.heading, t: p.timestamp || Date.now(), src: 'phone' };
  }
  /* Start receiving phone GPS. `who` is a key so several features can share one watch. */
  function startPhone(who) {
    G.need.add(who);
    if (G.watchId != null || G.replay) return;
    const cap = capability();
    if (cap.ok === false) { G.status = 'unavailable'; G.msg = cap.why; emit(); return; }
    G.status = 'acquiring'; G.msg = 'Waiting for a GPS fix…'; G.src = 'phone'; G.dts = []; emit();
    try {
      const asked = Date.now();
      G.watchId = navigator.geolocation.watchPosition(p => { realFix(); onFix(fromPosition(p)); }, e => {
        G.err = { code: e.code, msg: String(e.message || ''), ms: Date.now() - asked, t: Date.now() };
        G.status = e.code === 1 ? 'denied' : 'error';
        G.msg = e.code === 1 ? (window.self !== window.top ? 'Location is blocked in this embedded preview. Use the hosted version of DRIVE for real GPS.' : 'Location permission was denied. Enable it for this site in Settings › Safari › Location (or your browser\'s site settings).') : e.code === 3 ? 'No GPS fix yet. Move to open sky; recording continues when a fix arrives.' : 'Location error: ' + (e.message || 'unknown');
        if (e.code === 1) stopPhone(null, true);
        emit();
      }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    } catch (e) { G.status = 'error'; G.msg = String(e.message || e); emit(); }
  }
  function stopPhone(who, force) {
    if (who) G.need.delete(who);
    if (!force && G.need.size) return;
    if (G.watchId != null) { try { navigator.geolocation.clearWatch(G.watchId); } catch (e) { } }
    G.watchId = null; if (!G.replay) { G.status = force ? G.status : 'off'; }
    emit();
  }
  /* One-off location request from a button tap (a user gesture), used by the location help sheet. */
  // remembers that this phone has given DRIVE a real location at least once (for the getting-started checklist)
  function realFix() { const S = D.S; if (S && !S.demo && !(S.seen || {}).gotFix) { S.seen.gotFix = 1; D.save(); if (D.drive && D.drive.refresh) setTimeout(D.drive.refresh, 50); } }
  function probe() {
    return new Promise(res => {
      if (!('geolocation' in navigator)) return res({ ok: false, code: 0, msg: 'No location support', ms: 0 });
      const t0 = Date.now();
      try {
        navigator.geolocation.getCurrentPosition(p => { realFix(); onFix(fromPosition(p)); res({ ok: true, ms: Date.now() - t0, acc: p.coords.accuracy }); },
          e => { G.err = { code: e.code, msg: String(e.message || ''), ms: Date.now() - t0, t: Date.now() }; res({ ok: false, code: e.code, msg: String(e.message || ''), ms: Date.now() - t0 }); },
          { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
      } catch (e) { res({ ok: false, code: 0, msg: String(e.message || e), ms: 0 }); }
    });
  }
  async function permState() { try { if (!navigator.permissions || !navigator.permissions.query) return 'unknown'; return (await navigator.permissions.query({ name: 'geolocation' })).state; } catch (e) { return 'unknown'; } }

  /* Demo replay: feeds recorded sample fixes through exactly the same pipeline, time-compressed. */
  function startReplay(samples, rate, onEnd) {
    stopReplay();
    if (G.watchId != null) { try { navigator.geolocation.clearWatch(G.watchId); } catch (e) { } G.watchId = null; }
    G.src = 'demo'; G.status = 'acquiring'; G.dts = []; let i = 0; const wall0 = performance.now(), t0 = samples[0].t, base = Date.now();
    const R = G.replay = { rate, timer: 0, done: false, pause: false, acc: 0, last: wall0 };
    const tick = () => {
      if (G.replay !== R) return;
      const now = performance.now(); if (!R.pause) R.acc += (now - R.last) * R.rate; R.last = now;
      while (i < samples.length && samples[i].t - t0 <= R.acc) { const s = samples[i++]; onFix(Object.assign({}, s, { t: base + (s.t - t0), src: 'demo' })); }
      if (i >= samples.length) { R.done = true; G.replay = null; G.status = 'off'; emit(); onEnd && onEnd(); return; }
      R.timer = setTimeout(tick, 50);
    };
    tick();
    return R;
  }
  function stopReplay() { if (G.replay) { clearTimeout(G.replay.timer); G.replay = null; G.status = 'off'; emit(); } }
  function subscribe(fn) { subs.add(fn); return () => subs.delete(fn); }
  function quality() {
    const s = G.status;
    return { status: s, label: { good: 'GPS good', fair: 'GPS fair', poor: G.acc > 50 ? 'Approximate location' : 'GPS weak', acquiring: 'Acquiring GPS', off: 'GPS off', denied: 'Location blocked', unavailable: 'No GPS', error: 'GPS error' }[s] || s, acc: G.acc, hz: G.hz, msg: G.msg, src: G.src };
  }
  D.gps = { capability, probe, permState, startPhone, stopPhone, startReplay, stopReplay, subscribe, quality, state: G };

  /* ===================== Trip recorder ===================== */
  const REC = { on: false };
  const listeners = new Set();
  let unsub = null, wake = null, tickT = 0;
  const notify = () => listeners.forEach(fn => { try { fn(REC); } catch (e) { D.err('rec listener', e); } });

  function start(o) {
    o = o || {};
    if (REC.on) return REC;
    const S = D.S, car = S.cars.find(c => c.id === (o.car || S.active));
    if (!car) { D.toast('Add a vehicle first', 'car'); return null; }
    Object.assign(REC, {
      on: true, state: 'recording', car: car.id, demo: !!o.demo, t0: Date.now(), dest: o.dest || null, route: o.route || null, convoy: o.convoy || null,
      dist: 0, moving: 0, stopped: 0, paused: 0, L: null, stillSince: null, stops: [], gaps: [], rej: { acc: 0, jump: 0 }, fixes: 0, accSum: 0,
      elev: { ema: null, ref: null, gain: 0, loss: 0, min: null, max: null }, trail: [], cells: new Set(), newDist: 0, bridged: 0, spd: 0, hdg: null, events: [], K: {}, P: null, mv: false, hist: [],
      backgrounded: 0, hzSum: 0
    });
    REC.known = D.store2.cells(); REC.offline = !!o.offline;
    if (o.offline) return REC;
    unsub = subscribe(onRecFix);
    if (o.demo) { /* replay source started by caller */ } else startPhone('rec');
    acquireWake();
    D.track('trip_start', { demo: REC.demo });
    tickT = setInterval(() => { if (REC.state !== 'recording') REC.paused += 1; notify(); }, 1000);
    notify();
    return REC;
  }
  /* Constant-velocity Kalman filter in local metres. Smooths position noise and estimates speed and heading
   * when the phone reports no Doppler speed (laptops, first seconds after a fix, some phones). */
  function kfStep(K, f) {
    if (!K.o) K.o = { lat: f.lat, lon: f.lon, kx: 111320 * Math.cos(f.lat * Math.PI / 180), ky: 111320 };
    const zx = (f.lon - K.o.lon) * K.o.kx, zy = (f.lat - K.o.lat) * K.o.ky, r = Math.max(3, f.acc || 10) ** 2 * .5;
    if (!K.x) { K.x = [zx, 0]; K.y = [zy, 0]; K.Px = [r, 0, 25]; K.Py = [r, 0, 25]; K.t = f.t; K.n = 1; return; }
    const dt = Math.min(10, Math.max(.05, (f.t - K.t) / 1000)), q = 4; K.t = f.t; K.n++;
    [[K.x, K.Px, zx], [K.y, K.Py, zy]].forEach(([X, P, z]) => {
      X[0] += X[1] * dt;
      const p00 = P[0] + 2 * dt * P[1] + dt * dt * P[2] + q * dt ** 4 / 4, p01 = P[1] + dt * P[2] + q * dt ** 3 / 2, p11 = P[2] + q * dt * dt;
      const S = p00 + r, k0 = p00 / S, k1 = p01 / S, y = z - X[0];
      X[0] += k0 * y; X[1] += k1 * y; P[0] = (1 - k0) * p00; P[1] = (1 - k0) * p01; P[2] = p11 - k1 * p01;
    });
  }
  const kfPos = K => ({ lat: K.o.lat + K.y[0] / K.o.ky, lon: K.o.lon + K.x[0] / K.o.kx });
  const kfSpd = K => K.n > 2 ? Math.hypot(K.x[1], K.y[1]) : 0;
  function onRecFix(f) {
    if (!REC.on || !f) return;
    REC.fixes++; REC.accSum += f.acc; REC.hzSum += G.hz || 1;
    if (f.acc > 50) { REC.rej.acc++; REC.lastQ = 'poor'; notify(); return; }
    const L = REC.L; // last accepted fix
    if (!L) { REC.L = f; REC.first = f; REC.K = {}; kfStep(REC.K, f); REC.P = kfPos(REC.K); REC.trail.push({ lat: f.lat, lon: f.lon, t: f.t, s: f.spd || 0 }); elev(f); notify(); return; }
    const dt = (f.t - L.t) / 1000; if (dt <= 0) return;
    const implied = D.geo.dist(L, f) / dt;
    if (dt > 15) { REC.gaps.push({ t: L.t, dur: dt }); }
    // reject position jumps that imply impossible speed relative to the Doppler speed
    if (implied > 75 && implied > (f.spd || 0) * 1.8 + 10) { REC.rej.jump++; notify(); return; }
    if (dt > 30) { REC.K = {}; REC.hist = []; } // long gap: restart the filter from the new fix
    kfStep(REC.K, f);
    const P = kfPos(REC.K);
    // without Doppler, also require real displacement over the last ~8 s so position drift while parked is not "driving"
    const H = REC.hist || (REC.hist = []); H.push({ t: f.t, p: P }); while (H.length > 2 && f.t - H[1].t >= 10000) H.shift();
    const span = (f.t - H[0].t) / 1000, disp = span > 0 ? D.geo.dist(H[0].p, P) : 0;
    let raw = f.spd != null ? f.spd : kfSpd(REC.K);
    if (f.spd == null && span >= 3 && disp < Math.max(10, f.acc) * Math.min(1, span / 10)) raw = Math.min(raw, disp / span);
    // hysteresis so GPS jitter while parked does not count as driving
    const moving = REC.mv ? raw > .6 : raw > (f.spd != null ? 1.0 : 1.4); REC.mv = moving;
    REC.spd = moving ? (REC.spd ? REC.spd + .6 * (raw - REC.spd) : raw) : 0;
    if (f.hdg != null && raw > 1.5) REC.hdg = f.hdg; else if (raw > 2 && REC.K.n > 2) REC.hdg = (Math.atan2(REC.K.x[1], REC.K.y[1]) * 180 / Math.PI + 360) % 360;
    // distance: integrate the phone's Doppler speed when it reports one (much less noisy than positions); otherwise the smoothed track
    const dd = f.spd != null && L.spd != null && dt <= 5 ? (f.spd + L.spd) / 2 * dt : D.geo.dist(REC.P, P);
    if (moving) {
      if (REC.stillSince && f.t - REC.stillSince >= 30000) REC.stops.push({ lat: L.lat, lon: L.lon, t: REC.stillSince, dur: (f.t - REC.stillSince) / 1000 });
      REC.stillSince = null;
      if (REC.state === 'autopaused') { REC.state = 'recording'; REC.events.push({ t: f.t, e: 'resume' }); }
      if (REC.state === 'recording') {
        if (dt > 60) REC.bridged += dd;
        REC.dist += dd; REC.moving += Math.min(dt, 30);
        D.geo.cellsAlong(REC.P, P, (k, step) => { if (!REC.known.has(k) && !REC.cells.has(k)) REC.newDist += step; REC.cells.add(k); });
        const lt = REC.trail[REC.trail.length - 1];
        if (D.geo.dist(lt, P) > 5) REC.trail.push({ lat: P.lat, lon: P.lon, t: f.t, s: REC.spd });
      }
    } else {
      if (!REC.stillSince) REC.stillSince = L.t;
      if (REC.state === 'recording') REC.stopped += Math.min(dt, 60);
      if (REC.state === 'recording' && D.S.settings.autoPause && f.t - REC.stillSince > 120000) { REC.state = 'autopaused'; REC.events.push({ t: f.t, e: 'autopause' }); }
    }
    REC.L = f; REC.P = P;
    elev(f);
    notify();
  }
  function elev(f) {
    if (f.alt == null || (f.altAcc != null && f.altAcc > 25)) return;
    const E = REC.elev;
    E.ema = E.ema == null ? f.alt : E.ema + .25 * (f.alt - E.ema);
    if (E.ref == null) E.ref = E.ema;
    if (E.ema - E.ref > 3) { E.gain += E.ema - E.ref; E.ref = E.ema; } else if (E.ref - E.ema > 3) { E.loss += E.ref - E.ema; E.ref = E.ema; }
    E.min = E.min == null ? E.ema : Math.min(E.min, E.ema); E.max = E.max == null ? E.ema : Math.max(E.max, E.ema);
  }
  function pause() { if (!REC.on) return; REC.state = REC.state === 'paused' ? 'recording' : 'paused'; REC.events.push({ t: Date.now(), e: REC.state === 'paused' ? 'pause' : 'resume' }); notify(); }
  function finish(discard) {
    if (!REC.on) return null;
    clearInterval(tickT); if (unsub) unsub(); unsub = null;
    if (!REC.offline) { if (REC.demo) stopReplay(); else stopPhone('rec'); releaseWake(); }
    const S = D.S, car = S.cars.find(c => c.id === REC.car);
    let trip = null;
    if (!discard && REC.trail.length >= 2 && REC.dist > 50) {
      const pts = D.geo.simplify(REC.trail, 4);
      const miles = REC.dist / 1609.344;
      const v = car && car.vid ? D.vById(car.vid) : null;
      const mpg = (car && car.spec && car.spec.mpg) || (v && v.mpg) || null;
      trip = {
        id: D.uid(), car: REC.car, demo: REC.demo, src: REC.demo ? 'demo-replay' : 'phone-gps', t0: REC.trail[0].t, t1: REC.trail[REC.trail.length - 1].t, wall: Date.now() - REC.t0,
        dist: Math.round(REC.dist), moving: Math.round(REC.moving), stopped: Math.round(REC.stopped), stops: REC.stops.length, stopList: REC.stops.slice(0, 40),
        gain: Math.round(REC.elev.gain), loss: Math.round(REC.elev.loss), altMin: REC.elev.min, altMax: REC.elev.max,
        newDist: Math.round(REC.newDist), poly: D.geo.encode(pts), spdProfile: downsample(REC.trail.map(p => p.s), 120),
        q: { fixes: REC.fixes, rejAcc: REC.rej.acc, rejJump: REC.rej.jump, gaps: REC.gaps.length, gapSec: Math.round(REC.gaps.reduce((a, g) => a + g.dur, 0)), accAvg: REC.fixes ? +(REC.accSum / REC.fixes).toFixed(1) : null, hz: REC.fixes ? +(REC.hzSum / REC.fixes).toFixed(2) : null, bridged: Math.round(REC.bridged), backgrounded: REC.backgrounded },
        interrupted: REC.gaps.some(g => g.dur > 30) || REC.backgrounded > 0,
        fuelEst: mpg ? +(miles / mpg).toFixed(2) : null, fuelBasis: mpg ? 'EPA combined ' + mpg + ' mpg' : null,
        dest: REC.dest ? REC.dest.name : null, convoy: REC.convoy ? REC.convoy.name : null, name: '', notes: '', fav: false
      };
      trip.name = autoName(trip);
      if (REC.meta) Object.assign(trip, REC.meta);
      S.trips.unshift(trip);
      D.store2.addCells(REC.cells);
      if (car) car.trackedMi = (car.trackedMi || 0) + miles;
      if (!REC.offline) D.save(true);
      D.track('trip_finish', { mi: +miles.toFixed(1), demo: trip.demo });
    }
    const off = REC.offline;
    REC.on = false; REC.state = 'idle';
    if (!off) { notify(); D.ach && D.ach.check(); }
    return trip;
  }
  function downsample(a, n) { if (a.length <= n) return a.map(x => +x.toFixed(1)); const out = []; for (let i = 0; i < n; i++) out.push(+a[Math.floor(i * a.length / n)].toFixed(1)); return out; }
  function autoName(t) {
    const h = new Date(t.t0).getHours();
    const part = h < 5 ? 'Late-night drive' : h < 11 ? 'Morning drive' : h < 14 ? 'Midday drive' : h < 18 ? 'Afternoon drive' : h < 22 ? 'Evening drive' : 'Night drive';
    return (t.demo ? 'Demo · ' : '') + (t.dest ? 'Drive to ' + t.dest : part);
  }
  async function acquireWake() {
    if (!D.S.settings.wakeLock || !('wakeLock' in navigator)) return;
    try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } catch (e) { wake = null; }
  }
  function releaseWake() { try { wake && wake.release(); } catch (e) { } wake = null; }
  document.addEventListener('visibilitychange', () => {
    if (!REC.on) return;
    if (document.hidden) { if (!REC.demo) { REC.backgrounded++; REC.hiddenAt = Date.now(); } }
    else { if (REC.hiddenAt && Date.now() - REC.hiddenAt > 5000) { REC.events.push({ t: Date.now(), e: 'resumed-from-background', dur: (Date.now() - REC.hiddenAt) / 1000 }); D.toast('DRIVE was in the background. iPhone browsers may pause GPS while hidden, so part of this trip may be missing.', 'warn', { long: true }); } REC.hiddenAt = null; acquireWake(); }
  });
  const stats = () => {
    if (!REC.on) return null;
    const moving = REC.moving, avg = moving > 5 ? REC.dist / moving : 0;
    return { dist: REC.dist, elapsed: (Date.now() - REC.t0) / 1000, moving, stopped: REC.stopped, avg, spd: REC.spd, hdg: REC.hdg, state: REC.state, newDist: REC.newDist, gain: REC.elev.gain, stops: REC.stops.length, gaps: REC.gaps.length, rej: REC.rej.acc + REC.rej.jump };
  };
  function ingest(samples, carId, meta) { // offline processing of a stored sample log (used for demo data)
    start({ car: carId, demo: true, offline: true }); REC.meta = meta || null;
    const sh = G.hz; G.hz = 1; samples.forEach(onRecFix); G.hz = sh;
    return finish();
  }
  D.rec = { ingest, start, pause, finish, stats, state: REC, on: fn => { listeners.add(fn); return () => listeners.delete(fn); } };
})(window.D);
