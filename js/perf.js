/* DRIVE — closed-course performance measurement engine.
 * Works on any time-ordered speed source: phone GPS (~1 Hz), imported logs, or (future) external high-rate GNSS.
 * Times are found by linear interpolation of threshold crossings between samples. Distance is integrated
 * from speed (trapezoid), which is more robust than summing noisy positions. Displayed precision and the
 * confidence grade come from the measured sample rate and accuracy — never assumed.
 */
(function (D) {
  'use strict';
  const MPH = 0.44704, KMH = 1 / 3.6;
  const TESTS = [
    { id: '0-30', n: '0–30 mph', k: 'spd', a: 0, b: 30 * MPH },
    { id: '0-60', n: '0–60 mph', k: 'spd', a: 0, b: 60 * MPH, main: true },
    { id: '0-100k', n: '0–100 km/h', k: 'spd', a: 0, b: 100 * KMH },
    { id: '0-100', n: '0–100 mph', k: 'spd', a: 0, b: 100 * MPH },
    { id: '60-130', n: '60–130 mph', k: 'spd', a: 60 * MPH, b: 130 * MPH, main: true },
    { id: '100-200k', n: '100–200 km/h', k: 'spd', a: 100 * KMH, b: 200 * KMH },
    { id: 'eighth', n: '⅛ mile', k: 'dist', d: 201.168 },
    { id: 'quarter', n: '¼ mile', k: 'dist', d: 402.336, main: true },
    { id: 'half', n: '½ mile', k: 'dist', d: 804.672 },
    { id: 'brake60', n: '60–0 mph braking', k: 'brake', a: 60 * MPH, main: true }
  ];
  const tById = id => TESTS.find(t => t.id === id);
  const SRC = {
    'phone-gps': { n: 'Phone GPS', d: 'Measured with this phone\'s GPS (about 1 sample per second in a browser).' },
    'ext-gnss': { n: 'External GNSS', d: 'High-rate external GPS receiver. Requires the native app (Bluetooth).' },
    'import': { n: 'Imported log', d: 'Calculated by DRIVE from a speed log you imported.' },
    'manual': { n: 'Manual entry', d: 'Typed in by the owner. Not measured by DRIVE.' },
    'demo': { n: 'Demo sample', d: 'Synthetic sample data for trying the app. Not a measurement.' }
  };

  function median(a) { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; }

  /* samples: [{t (ms), spd (m/s), alt?, acc?, lat?, lon?}] */
  function analyze(samples, opts) {
    opts = opts || {};
    const S = samples.filter(s => s.spd != null && isFinite(s.spd)).sort((a, b) => a.t - b.t);
    if (S.length < 4) return { error: 'Not enough speed samples to analyse.' };
    const t = S.map(s => (s.t - S[0].t) / 1000), v = S.map(s => Math.max(0, s.spd));
    const dts = []; for (let i = 1; i < t.length; i++) dts.push(t[i] - t[i - 1]);
    const dtMed = median(dts) || 1, hz = 1 / dtMed;
    const gaps = dts.filter(d => d > Math.max(1.6, dtMed * 2.5)).length;
    const accs = S.map(s => s.acc).filter(x => x != null), accAvg = accs.length ? accs.reduce((a, b) => a + b, 0) / accs.length : null;
    // launch: first move after being stationary
    let i0 = -1;
    for (let i = 1; i < v.length; i++) if (v[i] > 0.45 && v[i - 1] <= 0.45) { const still = v.slice(Math.max(0, i - 3), i).every(x => x <= 0.6); if (still) { i0 = i; break; } }
    let tLaunch = null, launchNote = '';
    if (i0 > 0) {
      // back-extrapolate to v = 0 using the first measured acceleration (bounded between the previous sample and this one)
      const a = i0 + 1 < v.length ? (v[i0 + 1] - v[i0]) / (t[i0 + 1] - t[i0]) : v[i0] / (t[i0] - t[i0 - 1]);
      const aC = D.clamp(a, 2, 14);
      tLaunch = Math.max(t[i0 - 1], t[i0] - v[i0] / aC);
      launchNote = dtMed > 0.3 ? 'Launch moment estimated by back-extrapolating from the first moving samples.' : 'Launch detected from speed samples.';
    }
    // distance from speed (trapezoid), zeroed at launch
    const dist = [0]; for (let i = 1; i < v.length; i++) dist.push(dist[i - 1] + (v[i] + v[i - 1]) / 2 * (t[i] - t[i - 1]));
    let d0 = 0; if (tLaunch != null && i0 > 0) d0 = dist[i0 - 1];
    const dl = dist.map(x => x - d0);
    // rollout (1 ft) shifts start to when 0.3048 m has been covered
    let tStart = tLaunch, rollout = !!opts.rollout;
    if (tLaunch != null && rollout) { const c = cross(t, dl, 0.3048, i0 - 1); if (c) tStart = c.t; }
    const results = {};
    const uBase = 0.22 / hz + (hz < 5 ? 0.12 : 0.015) + (accAvg != null && accAvg > 6 ? 0.05 : 0);
    const dec = hz >= 9.5 && uBase < 0.06 ? 2 : 1;
    TESTS.forEach(T => {
      if (T.k === 'spd') {
        let ta;
        if (T.a === 0) { if (tStart == null) return; ta = tStart; } else { const c = cross(t, v, T.a, 0); if (!c) return; ta = c.t; }
        const cb = cross(t, v, T.b, 0, ta); if (!cb) return;
        // must be continuous acceleration (no lift) between a and b
        if (lifted(t, v, ta, cb.t)) { results[T.id] = { lift: true }; return; }
        results[T.id] = { val: cb.t - ta, u: T.a === 0 ? uBase + (dtMed > 0.3 ? 0.1 : 0) : uBase, dec };
      } else if (T.k === 'dist') {
        if (tStart == null) return;
        const c = cross(t, dl, T.d, Math.max(0, i0 - 1)); if (!c) return;
        const vi = c.i > 0 ? v[c.i - 1] + (v[c.i] - v[c.i - 1]) * c.f : v[c.i];
        if (lifted(t, v, tStart, c.t)) { results[T.id] = { lift: true }; return; }
        results[T.id] = { val: c.t - tStart, trap: vi, u: uBase + 0.1, dec };
      } else if (T.k === 'brake') {
        let k = -1; for (let i = 1; i < v.length; i++) if (v[i - 1] >= T.a && v[i] < T.a) { k = i; break; }
        if (k < 0) return;
        const f = (v[k - 1] - T.a) / (v[k - 1] - v[k] || 1e-9), tb = t[k - 1] + f * (t[k] - t[k - 1]), db = dist[k - 1] + f * (dist[k] - dist[k - 1]);
        let j = -1; for (let i = k; i < v.length; i++) if (v[i] <= 0.3) { j = i; break; }
        if (j < 0) return;
        const g = (v[j - 1] - 0.3) / (v[j - 1] - v[j] || 1e-9), te = t[j - 1] + g * (t[j] - t[j - 1]), de = dist[j - 1] + g * (dist[j] - dist[j - 1]);
        results[T.id] = { val: de - db, time: te - tb, u: (1 / hz) * T.a * 0.5, dec: 0, unit: 'm' };
      }
    });
    // slope over the run
    const alts = S.map(s => s.alt), hasAlt = alts.filter(a => a != null).length > 3;
    let slope = null, elevDelta = null;
    if (hasAlt && tStart != null) {
      const iS = Math.max(0, i0 - 1); const runEnd = endIdx(v, iS);
      const a0 = avgAlt(alts, iS, 3), a1 = avgAlt(alts, runEnd, 3), dd = dist[runEnd] - dist[iS];
      if (a0 != null && a1 != null && dd > 50) { elevDelta = a1 - a0; slope = elevDelta / dd * 100; }
    }
    let conf = 'Low';
    if (hz >= 9.5 && (accAvg == null || accAvg <= 2.5) && !gaps && (slope == null || Math.abs(slope) <= 1)) conf = 'High';
    else if (hz >= 4 && (accAvg == null || accAvg <= 5) && !gaps) conf = 'Medium';
    const trace = []; const step = Math.max(1, Math.floor(S.length / 240));
    for (let i = 0; i < S.length; i += step) trace.push([+(t[i] - (tStart || 0)).toFixed(2), +v[i].toFixed(2), +dl[i].toFixed(1), S[i].alt == null ? null : +S[i].alt.toFixed(1)]);
    return { results, q: { hz: +hz.toFixed(1), accAvg: accAvg == null ? null : +accAvg.toFixed(1), gaps, n: S.length, slope: slope == null ? null : +slope.toFixed(2), elevDelta: elevDelta == null ? null : +elevDelta.toFixed(1), rollout, launchNote }, conf, trace };
  }
  function cross(t, arr, target, from, afterT) {
    for (let i = Math.max(1, from || 1); i < arr.length; i++) {
      if (afterT != null && t[i] < afterT) continue;
      if (arr[i - 1] < target && arr[i] >= target) { const f = (target - arr[i - 1]) / (arr[i] - arr[i - 1] || 1e-9); return { t: t[i - 1] + f * (t[i] - t[i - 1]), i, f }; }
    }
    return null;
  }
  function lifted(t, v, ta, tb) { let peak = 0; for (let i = 0; i < v.length; i++) { if (t[i] < ta || t[i] > tb) continue; peak = Math.max(peak, v[i]); if (peak - v[i] > 1.4) return true; } return false; }
  function endIdx(v, from) { let k = from; for (let i = from; i < v.length; i++) { if (v[i] >= v[k]) k = i; else if (v[k] - v[i] > 3) break; } return k; }
  function avgAlt(a, i, n) { const xs = []; for (let k = i - n; k <= i + n; k++) if (a[k] != null) xs.push(a[k]); return xs.length ? xs.reduce((x, y) => x + y, 0) / xs.length : null; }

  /* formatting a result honestly */
  function fmtRes(r, T) {
    if (!r || r.lift) return '—';
    if (T.k === 'brake') return D.S.settings.units === 'metric' ? r.val.toFixed(1) + ' m' : (r.val * 3.28084).toFixed(0) + ' ft';
    return r.val.toFixed(r.dec != null ? r.dec : 1) + ' s';
  }
  function unc(r, T) { if (!r || r.lift || r.u == null) return ''; if (T.k === 'brake') return '± ' + (D.S.settings.units === 'metric' ? r.u.toFixed(1) + ' m' : (r.u * 3.28084).toFixed(0) + ' ft'); return '± ' + r.u.toFixed(r.dec === 2 ? 2 : 1) + ' s'; }

  /* ---------- live session ---------- */
  const SES = { state: 'idle' };
  const lis = new Set(); let unsub = null;
  const emit = () => lis.forEach(f => { try { f(SES); } catch (e) { D.err('perf lis', e); } });
  function arm(o) {
    disarm(true);
    Object.assign(SES, { state: 'arming', car: o.car, build: o.build, venue: o.venue, attest: true, rollout: !!o.rollout, demo: !!o.demo, samples: [], stillSince: null, started: null, peak: 0, msg: 'Waiting for a GPS fix', result: null });
    unsub = D.gps.subscribe(onFix);
    if (o.demo) { D.gps.startReplay(o.demo, 1, () => { if (SES.state === 'running') finishRun(); }); }
    else D.gps.startPhone('perf');
    emit();
  }
  function onFix(f) {
    if (!f || SES.state === 'idle' || SES.state === 'done') return;
    const sp = f.spd;
    if (sp == null) { SES.msg = 'This GPS source is not reporting speed. Performance timing needs Doppler speed.'; emit(); return; }
    if (SES.state === 'arming' || SES.state === 'ready') {
      if (sp < 0.3) { SES.stillSince = SES.stillSince || f.t; } else { SES.stillSince = null; }
      const good = f.acc <= 15;
      SES.samples.push(f); if (SES.samples.length > 30) SES.samples.shift();
      if (SES.state === 'arming' && SES.stillSince && f.t - SES.stillSince > 1500 && good) { SES.state = 'ready'; SES.msg = 'Ready. Timing starts automatically when the car moves.'; D.haptic('success'); }
      else if (SES.state === 'arming') SES.msg = !good ? 'Waiting for better GPS accuracy (±' + Math.round(f.acc) + ' m)' : 'Bring the car to a complete stop';
      if (SES.state === 'ready' && sp > 0.45) { SES.state = 'running'; SES.started = f.t; SES.msg = 'Recording'; }
      emit(); return;
    }
    if (SES.state === 'running') {
      SES.samples.push(f); SES.peak = Math.max(SES.peak, sp);
      // finish when stopped again, or after a long run
      if ((SES.peak > 5 && sp < 0.3) || f.t - SES.started > 90000) finishRun();
      emit();
    }
  }
  function finishRun() {
    const an = analyze(SES.samples, { rollout: SES.rollout });
    SES.state = 'done'; SES.result = an;
    if (!an.error && Object.keys(an.results).length) {
      const rec = { id: D.uid(), car: SES.car, build: SES.build, t: Date.now(), src: SES.demo ? 'demo' : 'phone-gps', demo: SES.demo, venue: SES.venue, attest: true, results: an.results, q: an.q, conf: an.conf, trace: an.trace, verified: false, notes: '' };
      D.S.perf.unshift(rec); D.save(true); SES.saved = rec; D.track('perf_run', { src: rec.src });
      D.ach.check();
    }
    stopSource(); emit();
  }
  function stopSource() { if (unsub) unsub(); unsub = null; if (SES.demo) D.gps.stopReplay(); else D.gps.stopPhone('perf'); }
  function disarm(silent) { if (SES.state === 'running' && SES.samples.length > 5) { finishRun(); return; } stopSource(); SES.state = 'idle'; if (!silent) emit(); }

  /* CSV import: "time,speed" rows. time in s or ms; speed unit chosen by user */
  function parseCSV(txt, unit) {
    const rows = txt.trim().split(/\r?\n/).map(l => l.split(/[,;\t]/).map(x => x.trim())).filter(r => r.length >= 2 && isFinite(parseFloat(r[0])) && isFinite(parseFloat(r[1])));
    if (rows.length < 4) return null;
    const k = unit === 'mph' ? MPH : unit === 'kmh' ? KMH : 1;
    let tt = rows.map(r => parseFloat(r[0])); const ms = tt[tt.length - 1] - tt[0] > 1000;
    return rows.map((r, i) => ({ t: (ms ? tt[i] : tt[i] * 1000), spd: parseFloat(r[1]) * k, alt: r[2] != null && isFinite(parseFloat(r[2])) ? parseFloat(r[2]) : null }));
  }

  D.perf = { TESTS, tById, SRC, analyze, fmtRes, unc, arm, disarm, session: SES, on: f => { lis.add(f); return () => lis.delete(f); }, parseCSV, MPH };
})(window.D);
