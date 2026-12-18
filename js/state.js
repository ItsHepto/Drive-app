/* DRIVE — app state: real (persisted) vs demo (in-memory, regenerated), coverage cells, milestones */
(function (D) {
  'use strict';
  const VER = 2;
  function fresh() {
    return {
      v: VER, created: Date.now(), onboarded: false,
      profile: { name: '', handle: '', photo: null, banner: null, bio: '', favBrand: null, home: '' },
      settings: { units: 'imperial', powerU: 'auto', torqueU: 'auto', weightU: 'auto', econU: 'auto', theme: 'dark', mapStyle: 'auto', cockpit: 'graphite', autoPause: true, wakeLock: true, geocode: false, analytics: false, haptics: true, sound: true, rollout: false, navVoice: true, navMap: 'auto' },
      privacy: { privateProfile: true, hidePlate: true, homeZone: { on: true, r: 400, lat: null, lon: null }, shareRoutes: false, convoyShare: false },
      social: { showDrivers: true, showReports: true, sharePublic: false, shareFriends: true, shareSpeed: false, anonReports: false, alerts: true, blocked: [] }, net: { joined: false }, reportsLocal: [],
      cars: [], active: null,
      trips: [], perf: [], places: { saved: [], meets: [] }, convoys: [], posts: [], follows: [],
      goals: {}, miles: {}, seen: {}, analytics: { events: [], funnel: {} }
    };
  }
  function migrate(s) {
    if (!s || s.v !== VER) return null; // v1 (game) saves are not carried into the real-car app
    const f = fresh();
    (function fill(t, src) { Object.keys(src).forEach(k => { if (t[k] === undefined) t[k] = src[k]; else if (src[k] && typeof src[k] === 'object' && !Array.isArray(src[k]) && t[k] && typeof t[k] === 'object') fill(t[k], src[k]); }); })(s, f);
    return s;
  }
  /* coverage cells live outside the main save (they grow large) */
  const CK = 'drive.cells.v2';
  let cellSet = null, demoCells = new Set();
  function cells() {
    if (D.S && D.S.demo) return demoCells;
    if (!cellSet) { cellSet = new Set(); try { const raw = localStorage.getItem(CK); if (raw) raw.split(',').forEach(k => k && cellSet.add(k)); } catch (e) { } }
    return cellSet;
  }
  function addCells(set) {
    const c = cells(); set.forEach(k => c.add(k));
    if (D.S && D.S.demo) return;
    try { localStorage.setItem(CK, Array.from(c).join(',')); } catch (e) { D.err('cells save', e); }
  }
  function wipeCells() { cellSet = new Set(); try { localStorage.removeItem(CK); } catch (e) { } }
  D.store2 = { fresh, migrate, cells, addCells, wipeCells, setDemoCells: s => { demoCells = s; } };

  /* ---------- helpers over the current state ---------- */
  const car = id => D.S.cars.find(c => c.id === (id || D.S.active)) || null;
  const carSpec = c => c && c.vid ? D.vById(c.vid) : null;
  // A car's display spec: factory database values overlaid by the owner's corrections
  // Reference-sheet figures only apply when the car's model year is one the entry covers (a 2013 S4 never
  // inherits a 2024 S4's numbers); catalog configuration first, reference sheet over it, owner's entries last.
  const refFits = (c, v) => !!v && (!c.year || !v.yrs || (c.year >= v.yrs[0] && c.year <= v.yrs[1]));
  const defined = o => { const r = {}; Object.keys(o || {}).forEach(k => { if (o[k] != null && o[k] !== '') r[k] = o[k]; }); return r; };
  function factory(c) {
    if (!c) return {};
    const v = carSpec(c), base = c.cfg && D.vds ? D.vds.flatten(c.cfg) : {};
    let ref = refFits(c, v) ? v : null;
    if (v && !ref) ref = { make: v.make, model: v.model, body: v.body, color: v.color, id: v.id };
    const out = Object.assign({}, base, defined(ref), defined(c.spec));
    if (c.cfg && c.cfg.trim) out.trim = c.cfg.trim;
    if (c.cfg && c.cfg.gen && !out.gen) out.gen = c.cfg.gen.label;
    if (c.cfg && c.cfg.gen && ref && ref.gen && c.cfg.gen.label) out.gen = c.cfg.gen.label;
    if (v && !refFits(c, v)) out._refOff = true;
    return out;
  }
  function carName(c, short) {
    if (!c) return '';
    const f = factory(c);
    const base = (c.year || f.year || '') + ' ' + (f.make || '') + ' ' + (f.model || '');
    return short ? (f.model || c.nick || 'Car') : (base.trim() + (f.trim && f.trim !== 'Base' ? ' ' + f.trim : ''));
  }
  function currentBuild(c) { return c && c.builds && c.builds.length ? c.builds[c.builds.length - 1] : { id: 'stock', name: 'Stock' }; }
  function odometer(c) { if (!c) return null; if (c.odo == null) return null; return Math.round(c.odo + (c.trackedMi || 0)); }
  function tripsFor(id) { return D.S.trips.filter(t => t.car === id); }
  function totals(list) {
    list = list || D.S.trips;
    const r = { trips: list.length, dist: 0, moving: 0, gain: 0, newDist: 0 };
    list.forEach(t => { r.dist += t.dist; r.moving += t.moving; r.gain += t.gain || 0; r.newDist += t.newDist || 0; });
    return r;
  }
  function weekTrips() { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return D.S.trips.filter(t => t.t0 >= d.getTime()); }
  D.st = { car, carSpec, factory, carName, currentBuild, odometer, tripsFor, totals, weekTrips };

  /* ---------- milestones (genuine, recorded events only; never speed) ---------- */
  const MS = [
    { id: 'first-drive', t: 'First recorded drive', d: 'Record a drive with GPS', test: X => X.trips >= 1 },
    { id: 'ten-drives', t: 'Ten drives', d: 'Record 10 drives', test: X => X.trips >= 10, goal: X => [X.trips, 10] },
    { id: '100mi', t: '100 miles logged', d: 'Record 100 miles', test: X => X.mi >= 100, goal: X => [X.mi, 100] },
    { id: '1000mi', t: '1,000 miles logged', d: 'Record 1,000 miles', test: X => X.mi >= 1000, goal: X => [X.mi, 1000] },
    { id: 'roads-25', t: 'Explorer', d: 'Drive 25 miles of roads new to you', test: X => X.newMi >= 25, goal: X => [X.newMi, 25] },
    { id: 'climb', t: 'Mountain roads', d: 'Climb 1,000 m in recorded drives', test: X => X.gain >= 1000, goal: X => [X.gain, 1000] },
    { id: 'garage', t: 'In the garage', d: 'Register your car', test: X => X.cars >= 1 },
    { id: 'photo', t: 'Portrait', d: 'Add a photo of your car', test: X => X.photos >= 1 },
    { id: 'first-mod', t: 'First modification', d: 'Log a modification', test: X => X.mods >= 1 },
    { id: 'maint', t: 'Looked after', d: 'Log a maintenance record', test: X => X.maint >= 1 },
    { id: 'first-run', t: 'First timed run', d: 'Record a closed-course performance run', test: X => X.runs >= 1 },
    { id: 'convoy', t: 'Convoy', d: 'Complete a convoy drive', test: X => X.convoys >= 1 },
    { id: 'meet', t: 'Meet regular', d: 'Save 3 car meets', test: X => X.meets >= 3, goal: X => [X.meets, 3] },
    { id: 'streak-3', t: 'On a roll', d: 'Drive 3 days in a row', test: X => X.streak >= 3, goal: X => [X.streak, 3] },
    { id: 'streak-7', t: 'Week streak', d: 'Drive 7 days in a row', test: X => X.streak >= 7, goal: X => [X.streak, 7] },
    { id: 'streak-30', t: 'Every day', d: 'Drive 30 days in a row', test: X => X.streak >= 30, goal: X => [X.streak, 30] }
  ];
  /* ---------- daily streak: consecutive local days with a real recorded drive (≥ 0.5 mi). Never speed-based. ---------- */
  const dayIdx = t => { const d = new Date(t); d.setHours(12, 0, 0, 0); return Math.floor(d.getTime() / 864e5); };
  const isoDay = i => { const d = new Date(i * 864e5); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); };
  function streak() {
    const days = new Set(D.S.trips.filter(t => t.dist >= 800 && (D.S.demo || !/demo/.test(t.src || ''))).map(t => dayIdx(t.t0)));
    const today = dayIdx(Date.now()), on = days.has(today);
    let cur = 0, d = on ? today : today - 1; while (days.has(d)) { cur++; d--; }
    let best = 0, run = 0, prev = null; Array.from(days).sort((a, b) => a - b).forEach(x => { run = prev === x - 1 ? run + 1 : 1; prev = x; if (run > best) best = run; });
    const last = cur ? (on ? today : today - 1) : null;
    return { cur, best, today: on, atRisk: cur > 0 && !on, last: last == null ? null : isoDay(last), week: Array.from({ length: 7 }, (_, i) => days.has(today - 6 + i)) };
  }
  function msStats() {
    const S = D.S, tt = totals();
    return { trips: S.trips.length, mi: tt.dist / 1609.344, newMi: tt.newDist / 1609.344, gain: tt.gain, cars: S.cars.length, photos: S.cars.reduce((a, c) => a + (c.photos || []).length, 0), mods: S.cars.reduce((a, c) => a + (c.mods || []).length, 0), maint: S.cars.reduce((a, c) => a + (c.maint || []).filter(m => m.done).length, 0), runs: S.perf.filter(p => p.src !== 'manual').length, convoys: S.trips.filter(t => t.convoy).length, meets: S.places.meets.length, streak: streak().best };
  }
  function check(quiet) {
    const S = D.S, X = msStats(); let got = [];
    MS.forEach(m => { if (!S.miles[m.id] && m.test(X)) { S.miles[m.id] = Date.now(); got.push(m); } });
    if (got.length) { D.save(); if (!quiet && !(D.rec && D.rec.state.on)) got.forEach(m => D.toast('Milestone · ' + D.esc(m.t), 'flag', { ms: 3200 })); }
    const k = streak();
    if (k.today && S.seen.streakDay !== k.last) { S.seen.streakDay = k.last; D.save(); if (!quiet && k.cur >= 2 && !(D.rec && D.rec.state.on)) setTimeout(() => D.toast(k.cur + '-day streak', 'flame', { ms: 3000 }), got.length ? 3400 : 0); }
    return got;
  }
  D.ach = { MS, check, stats: msStats, streak };
})(window.D);
