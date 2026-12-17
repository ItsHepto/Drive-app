/* DRIVE — Vehicle simulation model (virtual only; never real telemetry)
 * Longitudinal model: a = min(traction, P(rpm,throttle)/(m·v)) − drag − rolling
 * Traction coefficient is calibrated per vehicle by bisection so the simulated
 * 0–60 matches the published claim (or tested figure) when one exists.
 */
(function (D) {
  'use strict';
  const G = 9.81, MPH = 0.44704;
  const BODY_CDA = { mid: .66, wedge: .68, hyper: .72, gt: .7, rear: .7, muscle: .74, sedan: .68, wagon: .74, fastback: .66, hatch: .72, suv: 1.0, box: 1.6 };

  function tuneMods(t) {
    t = t || {};
    return {
      power: 1 + [0, .08, .16, .26][t.engine | 0],
      shift: [1, .7, .45][t.trans | 0],
      mass: 1 - [0, .04, .08][t.weight | 0],
      grip: 1 + [0, .05, .1, .16][t.tires | 0],
      corner: 1 + [0, .05, .1][t.susp | 0]
    };
  }

  const cache = {};
  function model(v, tune) {
    const key = v.id + JSON.stringify(tune || {});
    if (cache[key]) return cache[key];
    const m = tuneMods(tune);
    const mass = v.lb * 0.453592 * m.mass + 80;
    const eff = v.ev ? .9 : .84;
    const P = v.hp * 745.7 * eff * m.power;
    const cda = v.cda || BODY_CDA[v.body] || .7;
    let k = 0.5 * 1.225 * cda;
    const crr = 0.012 * mass * G;
    const physTop = Math.cbrt(P / k);
    let top;
    if (v.top && !v.lim) { top = v.top * MPH; k = Math.max(0.05, (P - crr * top) / (top ** 3)); }
    else if (v.top && v.lim) { top = Math.min(v.top * MPH, physTop); }
    else top = physTop * .97;
    if (v.lim && v.top && m.power > 1) top = v.top * MPH; // limiter stays in place
    const driven = /AWD|4WD/.test(v.drive) ? 1 : v.drive === 'FWD' ? .58 : (v.body === 'mid' || v.body === 'rear' || v.body === 'wedge' || v.body === 'hyper' ? .64 : .56);
    const gears = Math.max(1, v.gears || 6);
    const red = v.red || 16000;
    const mdl = { v, mass, P, k, crr, top, driven, gears, red, mods: m, turbo: /turbo|Supercharged/i.test(v.asp), sc: /Supercharged/.test(v.asp), boostMax: v.boost || (/turbo/i.test(v.asp) ? 1.3 : 0) };
    // gear top speeds — geometric spacing; last gear slightly over top speed
    const vg = []; const r1 = .26;
    for (let i = 0; i < gears; i++) vg.push(top * 1.04 * Math.pow(r1, (gears - 1 - i) / Math.max(1, gears - 1) * (gears > 1 ? 1 : 0)));
    if (gears > 1) { vg[0] = top * 1.04 * r1; for (let i = 1; i < gears; i++) vg[i] = vg[0] * Math.pow((top * 1.04) / vg[0], i / (gears - 1)); }
    mdl.vg = vg;
    // calibrate traction coefficient
    const target = (v.tested && v.tested.z60) || v.z60;
    if (target) {
      let lo = .4, hi = 3.0;
      for (let i = 0; i < 26; i++) { const mid = (lo + hi) / 2; mdl.mu = mid; const t = runTo(mdl, 60 * MPH); if (t > target) lo = mid; else hi = mid; }
      mdl.mu = (lo + hi) / 2; mdl.calibrated = true;
    } else {
      mdl.mu = (v.drive === 'AWD' ? 1.15 : 1.05) * (v.grip || 1); mdl.calibrated = false;
    }
    mdl.mu *= m.grip;
    mdl.lat = (v.grip || 1) * m.grip * m.corner;   // lateral grip in g (sim)
    mdl.brake = 1.0 * (v.grip || 1) * m.grip;       // braking decel in g (sim)
    mdl.z60 = runTo(mdl, 60 * MPH);
    mdl.qm = quarter(mdl);
    cache[key] = mdl;
    return mdl;
  }

  // power available at wheel for speed v (ignoring gear rpm for calibration; smooth curve)
  function accel(mdl, v, thr, boostF) {
    const vv = Math.max(v, 0.5);
    const pfac = mdl.v.ev ? 1 : (0.55 + 0.45 * Math.min(1, vv / (mdl.vg[0] || 10)));
    const P = mdl.P * thr * pfac * (boostF == null ? 1 : boostF);
    const trac = mdl.mu * G * mdl.driven;
    const drive = Math.min(trac, P / (mdl.mass * vv));
    const resist = (mdl.k * v * v + mdl.crr) / mdl.mass;
    return { a: drive - resist, tracLimited: P / (mdl.mass * vv) > trac };
  }
  function runTo(mdl, vt) {
    let v = 0, t = 0; const dt = 0.01;
    while (v < vt && t < 30) { v += accel(mdl, v, 1).a * dt; t += dt; }
    return t;
  }
  function quarter(mdl) {
    let v = 0, x = 0, t = 0; const dt = 0.01;
    while (x < 402.336 && t < 40) { v += Math.max(0, accel(mdl, v, 1).a) * dt; x += v * dt; t += dt; }
    return { t, v };
  }
  // trace for drag race (time-series positions)
  function trace(mdl, dist, maxT) {
    const out = []; let v = 0, x = 0, t = 0; const dt = 1 / 60;
    while (t < maxT) { if (x < dist) { v += Math.max(0, accel(mdl, Math.min(v, mdl.top), 1).a) * dt; v = Math.min(v, mdl.top); x += v * dt; } out.push([x, v]); t += dt; }
    return out;
  }

  /* ---- live state for driving ---- */
  function newState(mdl) { return { v: 0, gear: 1, rpm: 900, thr: 0, boost: 0, shiftT: 0, fuel: 1, slide: 0, tq: 0, pw: 0 }; }
  function step(st, mdl, inp, dt, mode) {
    // inp: {thr 0..1, brk 0..1, limit (m/s cap or null)}
    const v = st.v;
    const modeK = mode === 'Comfort' ? .55 : mode === 'Track' ? 1 : .85; // throttle mapping
    let thr = Math.min(1, inp.thr) ;
    thr = Math.pow(thr, mode === 'Comfort' ? 1.6 : 1) * (mode === 'Comfort' ? .8 : 1);
    st.thr += (thr - st.thr) * Math.min(1, dt * 10);
    // gears
    const g = mdl.gears;
    if (!mdl.v.ev && g > 1) {
      const vmax = mdl.vg[st.gear - 1];
      const ratio = v / vmax;
      const upAt = mode === 'Comfort' ? .62 : mode === 'Track' ? .97 : .9;
      if (st.shiftT > 0) st.shiftT -= dt;
      else if (ratio > upAt && st.gear < g && st.thr > .05) { st.gear++; st.shiftT = .18 * mdl.mods.shift; }
      else if (st.gear > 1 && v < mdl.vg[st.gear - 2] * (st.thr > .6 ? .72 : .5)) { st.gear--; st.shiftT = .12 * mdl.mods.shift; }
      st.rpm = Math.max(850, Math.min(mdl.red, (v / mdl.vg[st.gear - 1]) * mdl.red));
      if (v < 2) st.rpm = 850 + st.thr * 2600;
    } else if (mdl.v.ev) st.rpm = v / mdl.top * 18000;
    // boost
    if (mdl.turbo) {
      const tgt = mdl.sc ? st.thr * Math.min(1, st.rpm / 3000) : st.thr * Math.min(1, Math.max(0, (st.rpm - 1700) / 2300));
      st.boost += (tgt * mdl.boostMax - st.boost) * Math.min(1, dt * (mdl.sc ? 12 : 2.6));
    } else st.boost = 0;
    const bF = mdl.turbo ? .55 + .45 * (mdl.boostMax ? st.boost / mdl.boostMax : 1) : 1;
    const rpmF = mdl.v.ev ? 1 : (mdl.v.na ? .5 + .5 * Math.min(1, st.rpm / (mdl.red * .82)) : 1);
    const shiftCut = st.shiftT > 0 ? .15 : 1;
    const r = accel(mdl, v, st.thr * shiftCut * modeK + (1 - modeK) * st.thr * shiftCut * .7, bF * rpmF);
    let a = st.thr > .01 ? r.a : -(mdl.k * v * v + mdl.crr) / mdl.mass - (mdl.v.ev ? 1.1 : .7);
    if (inp.brk > 0) a = -mdl.brake * G * inp.brk - (mdl.k * v * v) / mdl.mass;
    st.v = Math.max(0, Math.min(mdl.top, v + a * dt));
    if (inp.limit != null && st.v > inp.limit) st.v = Math.max(inp.limit, st.v - 6 * dt);
    const ww = Math.max(st.v, .5);
    st.pw = Math.max(0, st.thr > .01 ? Math.min(mdl.P * st.thr * bF * rpmF, mdl.mu * G * mdl.driven * mdl.mass * ww) / (mdl.v.ev ? .9 : .84) / 745.7 : 0);
    st.tq = mdl.v.ev ? Math.min(mdl.v.tq || mdl.v.hp * 1.0, st.pw > 0 ? (mdl.v.tq || mdl.v.hp) * st.thr : 0) : (st.rpm > 0 ? st.pw * 5252 / Math.max(st.rpm, 1500) : 0);
    if (!mdl.v.ev && mdl.v.tq) st.tq = Math.min(st.tq, mdl.v.tq * 1.02);
    st.tracLimited = r.tracLimited && st.thr > .5 && v < 25;
    st.fuel = Math.max(0, st.fuel - (st.v * dt) / (mdl.v.ev ? 380000 : 520000) * (0.6 + st.thr));
    st.acc = a;
    return st;
  }

  // performance index (Forza-like class, virtual)
  function pi(v, tune) {
    const mdl = model(v, tune);
    const acc = Math.max(0, 12 - mdl.z60) / 10.5;           // 0..1
    const top = Math.min(1, (mdl.top / MPH - 100) / 180);
    const hand = Math.min(1, (mdl.lat - .8) / .7);
    const score = Math.round(100 + 899 * Math.min(1, acc * .45 + top * .25 + hand * .3));
    const cls = score >= 900 ? 'X' : score >= 800 ? 'S2' : score >= 700 ? 'S1' : score >= 600 ? 'A' : score >= 500 ? 'B' : score >= 400 ? 'C' : 'D';
    const col = { X: '#2fd07a', S2: '#2f7dff', S1: '#a66bff', A: '#ff3d3d', B: '#ff8a3d', C: '#e7c46b', D: '#5ab0e8' }[cls];
    return { score, cls, col };
  }
  function ratings(v, tune) {
    const mdl = model(v, tune);
    return {
      Acceleration: Math.round(Math.max(0, Math.min(10, (9 - mdl.z60) / .75)) * 10) / 10,
      'Top speed': Math.round(Math.max(0, Math.min(10, (mdl.top / MPH - 110) / 15)) * 10) / 10,
      Handling: Math.round(Math.max(0, Math.min(10, (mdl.lat - .75) / .065)) * 10) / 10,
      Launch: Math.round(Math.max(0, Math.min(10, (mdl.mu * mdl.driven - .4) / .11)) * 10) / 10,
      Braking: Math.round(Math.max(0, Math.min(10, (mdl.brake - .7) / .06)) * 10) / 10
    };
  }

  D.phys = { model, step, newState, trace, pi, ratings, MPH, G };
})(window.D);
