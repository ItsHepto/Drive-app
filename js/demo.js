/* DRIVE — Demo mode.
 * Everything here is SAMPLE DATA for trying the interface indoors. It lives in a separate in-memory state
 * that is never written into the owner's real save, and every screen shows a DEMO marker while it is active.
 * Sample GPS logs are generated along the roads of "Calder", an original fictional region (no real places),
 * then passed through the same recorder and timing code that real GPS uses.
 */
(function (D) {
  'use strict';
  const O = { lat: 34.0, lon: -140.0 }; // fictional region placed over open ocean so it can never be confused with real roads
  const toLL = (x, y) => ({ lat: O.lat - y / 111320, lon: O.lon + x / (111320 * Math.cos(O.lat * Math.PI / 180)) });
  const toXY = p => ({ x: (p.lon - O.lon) * 111320 * Math.cos(O.lat * Math.PI / 180), y: (O.lat - p.lat) * 111320 });
  let R = null;
  const gauss = () => { let u = 0, v = 0; while (!u) u = R(); while (!v) v = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const terrain = (x, y) => 120 + 260 * Math.max(0, 1 - Math.hypot(x - 6000, y - 26000) / 12000) + 180 * Math.max(0, 1 - Math.hypot(x - 8000, y - 4500) / 9000) + 25 * Math.sin(x / 1900) * Math.cos(y / 2300);

  function routeLine(a, b) {
    const W = D.world, r = W.route(a, b); if (!r) return null;
    const out = [];
    r.steps.forEach(st => { const e = W.edges[st.e]; let pts = e.pts.map(p => ({ x: p[0], y: p[1] })); let rad = Array.from(e.rad || []); if (e.a !== st.from) { pts.reverse(); rad.reverse(); } pts.forEach((p, i) => out.push({ x: p.x, y: p.y, lim: e.limit, rad: rad[i] || 9999, name: e.name })); });
    return out;
  }
  /* 1 Hz phone-like GPS log along a route; honours speed limits and gentle cornering */
  function synthLog(line, t0, o) {
    o = o || {};
    const cum = [0]; for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y));
    const L = cum[cum.length - 1];
    const at = s => { let lo = 0, hi = cum.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; } const f = (s - cum[lo]) / ((cum[hi] - cum[lo]) || 1); const a = line[lo], b = line[hi]; return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, lim: a.lim, rad: Math.min(a.rad, b.rad), ang: Math.atan2(b.y - a.y, b.x - a.x) }; };
    const limitAt = s => { let m = 99; for (let k = 0; k <= 160; k += 20) { const p = at(Math.min(L, s + k)); const vc = Math.sqrt(0.28 * 9.81 * Math.max(15, p.rad)); m = Math.min(m, Math.sqrt(vc * vc + 2 * 2.2 * k), p.lim * 0.44704 * (o.pace || 0.92)); } return m; };
    const out = []; let s = 0, v = 0, t = 0, stopUntil = -1, jumpAt = o.jump ? 140 + Math.floor(R() * 200) : -1, gapAt = o.gap ? 300 + Math.floor(R() * 200) : -1;
    const stops = (o.stops || []).slice();
    while (s < L - 2 && t < 7200) {
      if (stops.length && s >= stops[0].s && stopUntil < 0) { stopUntil = t + stops[0].dur; stops.shift(); }
      let target = t < stopUntil ? 0 : limitAt(s);
      if (s > L - 120) target = Math.min(target, Math.sqrt(2 * 2.0 * Math.max(0, L - s)));
      if (t >= stopUntil) stopUntil = -1;
      v += D.clamp(target - v, -2.6, 1.7); v = Math.max(0, v); s += v; t += 1;
      const p = at(Math.min(s, L)); const n = o.noise || 3.2;
      if (t === gapAt) { t += 24; continue; }
      const ll = toLL(p.x + gauss() * n, p.y + gauss() * n);
      const f = { t: t0 + t * 1000, lat: ll.lat, lon: ll.lon, acc: +(4 + R() * 5).toFixed(1), alt: terrain(p.x, p.y) + gauss() * 2.5, altAcc: 6, spd: Math.max(0, v + gauss() * 0.25), hdg: v > 1 ? ((90 - p.ang * 180 / Math.PI) % 360 + 360) % 360 : null };
      if (t === jumpAt) { const j = toLL(p.x + 380, p.y - 260); f.lat = j.lat; f.lon = j.lon; f.acc = 12; }
      out.push(f);
    }
    return out;
  }
  /* 10 Hz and 1 Hz acceleration logs from the published-spec model (synthetic, labelled demo) */
  function synthRun(v, hz, powerK, t0) {
    const mdl = D.phys.model(Object.assign({}, v, { hp: v.hp * powerK, id: v.id + '-k' + powerK, z60: powerK > 1 && v.z60 ? v.z60 - 0.3 : v.z60, tested: powerK > 1 ? null : v.tested }));
    const tr = D.phys.trace(mdl, 1200, 40); const out = [];
    const pre = 3; for (let k = 0; k < pre * hz; k++) out.push({ t: t0 + k * 1000 / hz, spd: Math.abs(gauss() * 0.04), acc: hz > 5 ? 1.2 : 4.5, alt: 210 + gauss() * (hz > 5 ? .3 : 1.5) });
    const launchOff = R() / hz; // launch does not line up with a sample
    for (let k = 0; ; k++) {
      const tt = k / hz + launchOff, idx = Math.min(tr.length - 1, Math.round(tt * 60));
      let sp = tr[idx][1], x = tr[idx][0];
      if (x > 900) break;
      out.push({ t: t0 + (pre + tt) * 1000, spd: Math.max(0, sp + gauss() * (hz > 5 ? 0.05 : 0.25)), acc: hz > 5 ? 1.2 : 4.5, alt: 210 + x * 0.004 + gauss() * (hz > 5 ? .3 : 1.5) });
    }
    // coast and brake to a stop
    let sp = out[out.length - 1].spd, tl = out[out.length - 1].t;
    while (sp > 0) { sp = Math.max(0, sp - 9.2 / hz); tl += 1000 / hz; out.push({ t: tl, spd: sp + (sp > 0 ? gauss() * 0.05 : 0), acc: hz > 5 ? 1.2 : 4.5, alt: 214 }); }
    return out;
  }

  function build() {
    R = D.rng(20261216);
    const S = D.store2.fresh(); S.demo = true; S.onboarded = true;
    S.profile = { name: 'Alex Morgan', handle: 'alex.drives', photo: null, bio: 'Weekend canyon drives, early mornings. B9 S4 since 2019.', favBrand: 'Audi', home: 'Calder City' };
    S.settings.units = 'imperial';
    const now = Date.now(), day = 86400000;
    const car1 = { id: 'demo-s4', vid: 'audi-s4-b9-2018', year: 2018, nick: 'Navarra', color: 'Navarra Blue', colorHex: '#22345a', photos: [], odo: 38120, odoDate: now - 60 * day, trackedMi: 0, purchase: { date: '2019-04-12', price: 47500 }, plate: 'DEMO 4S', vin: '', notes: 'Bought certified pre-owned with 9,800 miles.', fuel: 'Premium 91+', modStatus: 'modified',
      builds: [{ id: 'b-stock', name: 'Stock', date: '2019-04-12', notes: 'Factory configuration.' }, { id: 'b-st1', name: 'Stage 1', date: '2025-08-30', notes: 'ECU flash on 93 octane.', hp: null, src: 'none' }],
      mods: [
        { id: 'm1', date: '2023-05-20', cat: 'Wheels & tyres', name: 'Michelin Pilot Sport 4S, 255/35 R19', cost: 1480, odo: 29100, build: 'b-stock' },
        { id: 'm2', date: '2025-08-30', cat: 'Engine', name: 'Stage 1 ECU calibration (93 octane)', cost: 950, odo: 36400, build: 'b-st1', claim: 'Tuner claims gains; not dyno-verified on this car.' },
        { id: 'm3', date: '2025-09-14', cat: 'Intake', name: 'Closed-box intake', cost: 420, odo: 36720, build: 'b-st1' }
      ],
      maint: [
        { id: 'x1', type: 'Oil & filter', date: '2025-10-02', odo: 37050, done: true, cost: 189, shop: 'Independent specialist' },
        { id: 'x2', type: 'Brake fluid', due: new Date(now + 21 * day).toISOString().slice(0, 10), dueOdo: 40000, done: false },
        { id: 'x3', type: 'Oil & filter', due: null, dueOdo: 42050, done: false },
        { id: 'x4', type: 'Tyre rotation', date: '2025-06-11', odo: 35210, done: true, cost: 40 }
      ], dyno: [] };
    const car2 = { id: 'demo-mx5', vid: 'mazda-mx5-nd2', year: 2021, nick: '', color: 'Soul Red Crystal', colorHex: '#9b1b22', photos: [], odo: 11800, odoDate: now - 90 * day, trackedMi: 0, purchase: { date: '2021-06-02', price: 31900 }, plate: '', fuel: 'Premium', modStatus: 'stock', builds: [{ id: 'b-stock2', name: 'Stock', date: '2021-06-02' }], mods: [], maint: [{ id: 'y1', type: 'Oil & filter', date: '2025-04-02', odo: 11200, done: true, cost: 95 }], dyno: [] };
    S.cars = [car1, car2]; S.active = car1.id;

    const prev = D.S; D.S = S; D.store2.setDemoCells(new Set());
    const W = D.world, T = W.towns;
    const plan = [
      { a: 0, b: 1, d: 13, h: 7.2, n: 'Morning commute' }, { a: 1, b: 0, d: 13, h: 18.1 }, { a: 0, b: 2, d: 9, h: 9.5, gap: true, n: 'Northfield run' },
      { a: 2, b: 7, d: 6, h: 6.6, n: 'Sunrise in the hills' }, { a: 0, b: 4, d: 4, h: 16.4, jump: true }, { a: 4, b: 9, d: 2, h: 8.1, car: car2.id, n: 'Top-down to the lakes' }, { a: 9, b: 0, d: 2, h: 11.3, car: car2.id }, { a: 1, b: 11, d: 1, h: 7.9, n: 'Pine Ridge loop' }
    ];
    plan.forEach(p => {
      const line = routeLine(T[p.a % T.length].id, T[p.b % T.length].id); if (!line) return;
      const t0 = now - p.d * day - (24 - p.h) * 3600000;
      const cum = line.length; const stops = [{ s: 1500 + R() * 2000, dur: 35 + R() * 40 }];
      const log = synthLog(line, t0, { jump: p.jump, gap: p.gap, stops, pace: .88 + R() * .07 });
      const trip = D.rec.ingest(log, p.car || car1.id, { demoLog: true });
      if (trip && p.n) trip.name = 'Demo · ' + p.n;
    });
    // performance sessions (synthetic)
    const v = D.vById('audi-s4-b9-2018');
    const runs = [
      { hz: 1, k: 1, b: car1.builds[0], d: 400, venue: 'Calder Raceway (fictional demo venue)' },
      { hz: 10, k: 1, b: car1.builds[0], d: 400, venue: 'Calder Raceway (fictional demo venue)' },
      { hz: 10, k: 1.17, b: car1.builds[1], d: 80, venue: 'Calder Raceway (fictional demo venue)' },
      { hz: 10, k: 1.18, b: car1.builds[1], d: 50, venue: 'Calder Raceway (fictional demo venue)' }
    ];
    runs.forEach(r => {
      const log = synthRun(v, r.hz, r.k, now - r.d * day);
      const an = D.perf.analyze(log, {});
      if (an.error) return;
      S.perf.push({ id: D.uid(), car: car1.id, build: r.b.id, t: now - r.d * day, src: 'demo', demoHz: r.hz, demo: true, venue: r.venue, attest: true, results: an.results, q: an.q, conf: an.conf, trace: an.trace, verified: false, notes: r.hz === 1 ? 'Sample at phone-GPS rate (1 Hz)' : 'Sample at external-receiver rate (10 Hz)' });
    });
    S.perf.sort((a, b) => b.t - a.t);
    S.perf.sort((a, b) => b.t - a.t);
    S.places.saved = [{ id: 'sv1', name: 'Kestrel Point overlook', ...toLL(W.pois[0].x, W.pois[0].y), kind: 'viewpoint' }];
    S.places.meets = [{ id: 'mt1', name: 'Saturday coffee & cars', when: nextDow(6, 8), where: 'Calder City harbour lot', ...toLL(T[0].x + 300, T[0].y + 200), notes: 'Sample meet (demo).', mine: true }];
    S.convoys = [{ id: 'cv1', name: 'Sunday hill loop', code: 'DEMO42', when: nextDow(0, 7.5), dest: 'Pine Ridge', members: ['me', 'sam', 'priya', 'jo'], privacy: 'friends', share: false, mine: true }];
    S.posts = [];
    S.miles = {}; D.ach.check(true);
    S.demoPeople = PEOPLE;
    D.S = prev;
    return S;
  }
  function nextDow(dow, hour) { const d = new Date(); d.setHours(Math.floor(hour), (hour % 1) * 60, 0, 0); d.setDate(d.getDate() + ((dow - d.getDay() + 7) % 7 || 7)); return d.getTime(); }
  const PEOPLE = [
    { id: 'sam', name: 'Sam Okafor', car: 'bmw-m3c-g80', carName: '2021 BMW M3 Competition', status: 'Drove 42 mi yesterday' },
    { id: 'priya', name: 'Priya Natarajan', car: 'porsche-gt4rs', carName: '2022 Porsche 718 Cayman GT4 RS', status: 'Logged a track day' },
    { id: 'jo', name: 'Jo Lindqvist', car: 'toyota-gr-corolla', carName: '2023 Toyota GR Corolla', status: 'Added a modification' },
    { id: 'maya', name: 'Maya Ortiz', car: 'honda-civic-si-fe1', carName: '2022 Honda Civic Si', status: 'Joined Sunday hill loop' }
  ];
  /* demo live drive: replay a sample log through the live recorder */
  function liveLog(destTown) {
    R = D.rng(Date.now() & 0xffff);
    const W = D.world, here = D.S.lastDemoNode != null ? D.S.lastDemoNode : W.towns[0].id;
    const to = destTown != null ? destTown : W.towns[1 + Math.floor(R() * 8)].id;
    const line = routeLine(here, to); if (!line) return null;
    D.S.lastDemoNode = to;
    return { log: synthLog(line, Date.now(), { stops: [{ s: 900, dur: 25 }] }), line: line.map(p => toLL(p.x, p.y)) };
  }
  function perfLog() { R = D.rng(Date.now() & 0xffff); const c = D.st.car(); const v = D.st.carSpec(c) || D.vById('audi-s4-b9-2018'); return synthRun(v.hp ? v : D.vById('audi-s4-b9-2018'), 10, 1, Date.now()); }

  D.demo = { build, toLL, toXY, origin: O, liveLog, perfLog, routeLine, PEOPLE };
})(window.D);
