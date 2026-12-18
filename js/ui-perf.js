/* DRIVE — Performance: closed-course timing (phone GPS), results, history by build, rankings, comparison, devices */
(function (D) {
  'use strict';
  const esc = s => D.esc(s);
  const W = 'wrapx';
  let view = 'runs';
  const NOWY = new Date().getFullYear() + 1;
  const P = () => D.perf;

  /* ---------- tab ---------- */
  function render() {
    const S = D.S, el = D.$('#scr-perf');
    let h = '<div class="ph"><div class="grow"><h1>Performance</h1><div class="sub">Closed-course timing and the numbers behind your car</div></div><div class="acts">' + (S.demo ? '<span class="demo-flag">DEMO</span>' : '') + '</div></div>';
    h += '<div class="' + W + '"><div class="seg ptabs" id="pfTabs" style="margin-top:4px">' + [['runs', 'My runs'], ['explore', 'Explore'], ['rank', 'Rankings'], ['cmp', 'Compare']].map(([k, n]) => '<button data-v="' + k + '" class="' + (view === k ? 'on' : '') + '">' + n + '</button>').join('') + '</div><div id="pfBody" style="margin-top:18px"></div></div>';
    el.innerHTML = h;
    el.querySelectorAll('#pfTabs button').forEach(b => b.onclick = () => { view = b.dataset.v; render(); });
    const body = el.querySelector('#pfBody');
    ({ runs: runsView, explore: el => D.cat.exploreView(el), rank: rankView, cmp: cmpView, dev: devView })[view](body);
  }

  /* ---------- my runs ---------- */
  function runsView(el) {
    const S = D.S, car = D.st.car();
    if (!car) { el.innerHTML = '<div class="empty">' + D.ic('timer') + '<h3>Add your car first</h3><p>Runs are recorded against a specific vehicle and build stage.</p><button class="btn" data-act="addCar">Add your car</button></div>'; return; }
    const b = D.st.currentBuild(car), runs = S.perf.filter(r => r.car === car.id), bRuns = runs.filter(r => r.build === b.id);
    const m60 = D.garage.best(bRuns, '0-60'), f = D.st.factory(car);
    let h = '<div class="row" style="gap:14px">' + D.ui.carImg({ car, cls: 'thumb' }) + '<div class="grow"><div style="font-weight:650">' + esc(D.st.carName(car)) + '</div><div class="small dim">' + esc(b.name) + ' build' + (S.cars.length > 1 ? ' · change in Garage' : '') + '</div></div></div>';
    h += '<div style="margin:22px 0 6px"><div class="kick">BEST 0–60 MPH · ' + esc(b.name.toUpperCase()) + '</div>' + (m60 ? '<div class="big num" style="margin-top:6px">' + P().fmtRes(m60.r, P().tById('0-60')).replace(' s', '<small>s</small>') + '</div>' : '<div style="font:600 30px/1.2 var(--ui);margin-top:8px;color:var(--ink3)">Not measured yet</div>') + '<div class="small dim" style="margin-top:6px">' + (m60 ? esc(P().unc(m60.r, P().tById('0-60'))) + ' · ' + confHTML(m60.run.conf) + ' · ' + esc(P().SRC[m60.run.src].n) : 'No runs on this build yet') + (f.z60 ? ' · Factory claim ' + f.z60 + ' s' : '') + '</div></div>';
    h += '<button class="btn block startbtn" style="margin-top:18px" data-act="perfSession">' + D.ic('timer') + 'New timing session</button>';
    h += '<div class="g2" style="margin-top:10px"><button class="btn ghost sm" data-act="perfImport">' + D.ic('upload') + 'Import log</button><button class="btn ghost sm" data-act="perfManual">' + D.ic('edit') + 'Enter a time</button></div>';
    // PBs
    const tests = P().TESTS.filter(T => runs.some(r => r.results[T.id] && !r.results[T.id].lift));
    const pbRow = T => { const m = D.garage.best(runs, T.id); const bn = (car.builds || []).find(x => x.id === m.run.build); return '<button class="li" data-act="openRun" data-id="' + m.run.id + '"><div class="grow"><div class="t">' + T.n + '</div><div class="s">' + esc((bn ? bn.name : '') + ' · ' + P().SRC[m.run.src].n + ' · ' + D.f2.dateS(m.run.t)) + '</div></div><div class="v num" style="color:var(--ink);font-size:17px;font-weight:600">' + P().fmtRes(m.r, T) + '</div>' + D.ic('chev', 'chev') + '</button>'; };
    if (tests.length) h += '<div class="sec"><div class="sech"><h2>Personal bests</h2><span class="dim small">All builds</span></div><div class="list">' + tests.slice(0, 4).map(pbRow).join('') + '</div>' + (tests.length > 4 ? '<details class="more"><summary>' + (tests.length - 4) + ' more</summary><div class="list" style="margin-top:8px">' + tests.slice(4).map(pbRow).join('') + '</div></details>' : '') + '</div>';
    // build progression
    const builds = (car.builds || []).filter(bd => runs.some(r => r.build === bd.id && r.results['0-60'] && !r.results['0-60'].lift));
    if (builds.length > 1) {
      const mx = Math.max(...builds.map(bd => D.garage.best(runs.filter(r => r.build === bd.id), '0-60').r.val));
      h += '<div class="sec"><div class="sech"><h2>Build progression</h2><span class="dim small">Best 0–60</span></div><div class="bars">' + builds.map(bd => { const m = D.garage.best(runs.filter(r => r.build === bd.id), '0-60'); return '<div class="b"><span>' + esc(bd.name) + '</span><i style="width:' + (m.r.val / mx * 100) + '%;' + (bd.id === b.id ? '' : 'opacity:.45') + '"></i><span class="v">' + P().fmtRes(m.r, P().tById('0-60')) + '</span></div>'; }).join('') + '</div><p class="tiny dim3" style="margin:8px 0 0">Compare like with like: differences smaller than the ± shown on each run are within measurement uncertainty.</p></div>';
    }
    h += '<div class="sec"><div class="sech"><h2>Runs</h2></div>' + (runs.length ? runs.slice(0, 5).map(runRow).join('') + (runs.length > 5 ? '<details class="more"><summary>' + (runs.length - 5) + ' older runs</summary>' + runs.slice(5, 40).map(runRow).join('') + '</details>' : '') : '<p class="dim small" style="margin:0">No runs yet. Start a timing session at a track day or closed course, or enter a time from a slip or meter.</p>') + '</div>';
    h += '<div class="list" style="margin-top:22px">' + '<button class="li" data-act="pDevices"><div class="lic">' + D.ic('bt') + '</div><div class="grow"><div class="t">Timing devices</div><div class="s">Phone GPS, external GPS, OBD-II, imports</div></div>' + D.ic('chev', 'chev') + '</button></div>';
    h += '<div class="sec" style="margin-bottom:10px"><div class="note">' + D.ic('info') + '<span>Use timing only on a closed course or at a sanctioned event, never on public roads. Browser GPS updates about once per second, so results show their uncertainty and are less precise than dedicated 10–25 Hz performance meters.</span></div></div>';
    el.innerHTML = h;
  }
  function confHTML(c) { return c ? '<span class="conf ' + c + '"><i><b></b><b></b><b></b></i>' + c + '</span>' : ''; }
  function mainOf(r) { const order = ['0-60', 'quarter', '0-100k', '0-30', 'eighth', '60-130', 'brake60', '0-100', 'half', '100-200k']; const id = order.find(k => r.results[k] && !r.results[k].lift); return id ? { T: P().tById(id), x: r.results[id] } : null; }
  function runRow(r) {
    const m = mainOf(r), car = D.st.car(r.car), bn = car && (car.builds || []).find(b => b.id === r.build);
    return '<button class="prun" data-act="openRun" data-id="' + r.id + '"><div class="v">' + (m ? P().fmtRes(m.x, m.T) : '—') + '</div><div class="grow"><div class="t">' + (m ? m.T.n : 'Run') + (r.demo ? ' <span class="badge demo">DEMO</span>' : '') + '</div><div class="s">' + esc([D.f2.dateS(r.t), bn ? bn.name : null, P().SRC[r.src].n].filter(Boolean).join(' · ')) + ' ' + confHTML(r.conf) + '</div></div>' + D.ic('chev', 'chev') + '</button>';
  }

  /* ---------- session ---------- */
  function sessionPage() {
    const S = D.S, car = D.st.car(); if (!car) { D.garage.addCar(); return; }
    const st = { venue: S.lastVenue || '', attest: false, rollout: !!S.settings.rollout };
    let off = null;
    const pg = D.ui.push({ title: 'Timing session', onClose: () => { off && off(); if (P().session.state !== 'idle' && P().session.state !== 'done') P().disarm(true); }, render: api => {
      const ses = P().session;
      if (ses.state === 'idle' || ses.state === 'done' && !ses.saved) return setup(api);
      armView(api);
    } });
    function setup(api) {
      const cap = D.gps.capability();
      api.body.innerHTML = '<div class="' + W + '"><div class="row" style="gap:14px;margin:8px 0 20px">' + D.ui.carImg({ car, cls: 'thumb' }) + '<div><div style="font-weight:650">' + esc(D.st.carName(car)) + '</div><div class="small dim">' + esc(D.st.currentBuild(car).name) + ' build</div></div></div>' +
        '<div class="kick" style="margin-bottom:8px">MEASURED AUTOMATICALLY</div><div class="chips" style="flex-wrap:wrap;margin-bottom:22px">' + P().TESTS.map(T => '<span class="chip">' + T.n + '</span>').join('') + '</div>' +
        '<div class="field"><label>Venue</label><input class="inp" id="sV" value="' + esc(st.venue) + '" placeholder="Track, drag strip or private test area"></div>' +
        '<div class="li" style="padding:6px 0;min-height:0"><div class="grow"><div class="t" style="font-size:14.5px">1-ft rollout</div><div class="s">Subtracts the first foot, like US drag strips and magazine tests.</div></div>' + D.ui.toggle(st.rollout, 'id="sR"') + '</div>' +
        '<button class="chk' + (st.attest ? ' on' : '') + '" id="sA" style="text-align:left;width:100%"><span class="box">' + D.ic('check') + '</span><span>I am on a closed course or at a sanctioned event, away from public roads and other traffic. I will not handle the phone while the car is moving.</span></button>' +
        '<div class="note" style="margin:6px 0 18px">' + D.ic('info') + '<span><b>Phone GPS limits.</b> Browsers report GPS about once per second. DRIVE interpolates thresholds and shows ± uncertainty, but results are not equivalent to a dedicated 10–25 Hz GNSS meter. Mount the phone with a clear view of the sky.</span></div>' +
        (S.demo ? '<button class="btn block startbtn" id="sDemo">' + D.ic('play') + 'Replay a demo run</button><p class="tiny dim3" style="text-align:center;margin:10px 0 30px">Demo runs replay a synthetic 10 Hz log and are labelled as demo data.</p>' :
          '<button class="btn block startbtn" id="sGo"' + (st.attest ? '' : ' disabled') + '>' + D.ic('timer') + 'Arm timer</button>' + (cap.ok !== true ? '<p class="tiny dim" style="margin:10px 0 0">' + esc(cap.why || '') + '</p>' : '') + '<div style="height:30px"></div>') + '</div>';
      const $ = s => api.body.querySelector(s);
      $('#sV').oninput = e => { st.venue = e.target.value; };
      $('#sR').onclick = () => { st.rollout = !st.rollout; S.settings.rollout = st.rollout; D.save(); setup(api); };
      $('#sA').onclick = () => { st.attest = !st.attest; setup(api); };
      if ($('#sGo')) $('#sGo').onclick = () => { if (!st.venue.trim()) { $('#sV').focus(); D.toast('Add the venue name', 'flag'); return; } S.lastVenue = st.venue; D.save(); go(api, null); };
      if ($('#sDemo')) $('#sDemo').onclick = () => go(api, D.demo.perfLog());
    }
    function go(api, demo) {
      off = P().on(() => { if (P().session.state === 'done') { off(); off = null; const sv = P().session.saved; if (sv) { D.ui.pop(pg); openRun(sv.id); D.haptic('success'); } else armView(api); } else armView(api); });
      P().arm({ car: car.id, build: D.st.currentBuild(car).id, venue: demo ? 'Calder Raceway (fictional demo venue)' : st.venue.trim(), rollout: st.rollout, demo });
      armView(api);
    }
    function armView(api) {
      const ses = P().session, f = D.gps.state.last, spd = f && f.spd != null ? f.spd : 0;
      const lbl = { arming: 'Getting ready', ready: 'Ready', running: 'Running', done: 'Finished' }[ses.state] || '';
      api.body.innerHTML = '<div class="' + W + '"><div class="armbox"><div class="ring ' + ses.state + '"><div><b class="num">' + Math.round(D.fmt.spd(spd)) + '</b><span>' + D.fmt.su().toUpperCase() + '</span></div></div><div style="font:650 20px var(--ui);margin-top:10px">' + lbl + '</div><div class="dim" style="max-width:300px">' + esc(ses.state === 'done' ? (ses.result && ses.result.error ? ses.result.error : 'No complete test thresholds were reached.') : ses.msg || '') + '</div>' +
        (ses.state === 'running' ? '<div class="tiny dim3">Timing stops automatically when the car comes to a stop.</div>' : '') +
        '<div class="row" style="gap:10px;margin-top:6px">' + D.gps.quality().label + ' · ' + (D.gps.state.hz ? D.gps.state.hz.toFixed(1) + ' Hz' : '— Hz') + '</div></div>' +
        (ses.state === 'done' ? '<button class="btn block" id="aAgain">Try again</button>' : '<button class="btn ghost block" id="aStop">' + (ses.state === 'running' ? 'Stop and analyse' : 'Cancel') + '</button>') + '</div>';
      const s = api.body.querySelector('#aStop'); if (s) s.onclick = () => { if (ses.state === 'running') P().disarm(); else { P().disarm(); off && off(); off = null; setup(api); } };
      const a = api.body.querySelector('#aAgain'); if (a) a.onclick = () => { P().session.state = 'idle'; setup(api); };
    }
  }

  /* ---------- result page ---------- */
  function openRun(id) {
    D.ui.push({ title: 'Run', render: api => {
      const S = D.S, r = S.perf.find(x => x.id === id); if (!r) { api.close(); return; }
      const car = D.st.car(r.car), bn = car && (car.builds || []).find(b => b.id === r.build), m = mainOf(r), src = P().SRC[r.src];
      let h = '<div class="' + W + '">' + (r.demo ? '<div class="note warn" style="margin:4px 0 14px">' + D.ic('warn') + '<span>Demo sample: synthetic data for trying the app. It is not a measurement of any car.</span></div>' : '');
      h += '<div class="res-hero"><div class="kick">' + (m ? m.T.n.toUpperCase() : 'RUN') + '</div><div class="big num">' + (m ? P().fmtRes(m.x, m.T).replace(/ (s|ft|m)$/, '<small>$1</small>') : '—') + '</div><div class="row" style="margin-top:10px;gap:10px;flex-wrap:wrap"><span class="dim">' + (m ? esc(P().unc(m.x, m.T)) : '') + '</span>' + confHTML(r.conf) + '<span class="badge">' + esc(src.n) + '</span>' + (r.verified ? '<span class="badge ok">Verified</span>' : '<span class="badge">Unverified</span>') + '</div></div>';
      h += '<div class="row" style="gap:12px;margin:18px 0 4px">' + (car ? D.ui.carImg({ car, cls: 'thumb' }) : '') + '<div class="grow"><div style="font-weight:650">' + esc(car ? D.st.carName(car) : 'Removed vehicle') + '</div><div class="small dim">' + esc([bn ? bn.name + ' build' : null, r.venue, D.f2.dateS(r.t) + ' ' + D.f2.timeS(r.t)].filter(Boolean).join(' · ')) + '</div></div></div>';
      // all results
      const rows = P().TESTS.filter(T => r.results[T.id]);
      h += '<div class="sec"><div class="sech"><h2>Results</h2></div><div class="list">' + rows.map(T => { const x = r.results[T.id]; return '<div class="li"><div class="grow"><div class="t">' + T.n + '</div>' + (x.lift ? '<div class="s" style="color:var(--amber)">Lift detected. Not a valid result.</div>' : x.trap ? '<div class="s">Trap ' + Math.round(D.fmt.spd(x.trap)) + ' ' + D.fmt.su() + '</div>' : '') + '</div><div style="text-align:right"><div class="num" style="font-size:18px;font-weight:600">' + P().fmtRes(x, T) + '</div><div class="tiny dim3">' + esc(P().unc(x, T)) + '</div></div></div>'; }).join('') + '</div></div>';
      if (r.trace && r.trace.length > 3) h += '<div class="sec"><div class="sech"><h2>Speed</h2><span class="dim small">' + D.fmt.su() + ' vs time</span></div><div id="chS"></div></div><div class="sec"><div class="sech"><h2>Acceleration</h2><span class="dim small">g vs time</span></div><div id="chA"></div></div>' + (r.trace.some(p => p[3] != null) ? '<div class="sec"><div class="sech"><h2>Elevation</h2><span class="dim small">m vs distance</span></div><div id="chE"></div></div>' : '');
      const q = r.q || {};
      h += '<div class="sec"><div class="sech"><h2>Data quality</h2></div><div class="list">' +
        qrow('Source', esc(src.n)) + (q.hz != null ? qrow('Sample rate', q.hz + ' Hz') : '') + (q.accAvg != null ? qrow('Avg horizontal accuracy', '± ' + q.accAvg + ' m') : '') + (q.gaps != null ? qrow('Signal gaps', q.gaps) : '') +
        (q.slope != null ? qrow('Course slope', (q.slope > 0 ? '+' : '') + q.slope + '%' + (Math.abs(q.slope) > 1 ? ' <span class="badge warn">Over 1%</span>' : '')) : '') + qrow('Rollout', q.rollout ? '1 ft applied' : 'None') + (q.launchNote ? qrow('Launch', esc(q.launchNote)) : '') +
        qrow('Weather & air density', '<span class="dim">Not recorded</span>') + qrow('Closed course confirmed', r.attest ? 'Yes' : '—') + '</div><p class="tiny dim3" style="margin:8px 2px 0">' + esc(src.d) + ' Confidence considers sample rate, accuracy, gaps and slope.</p></div>';
      h += '<div class="sec"><div class="field"><label>Notes</label><textarea class="inp" id="rN" rows="2" style="height:auto;padding:12px 14px" placeholder="Tyres, temperature, fuel load…">' + esc(r.notes || '') + '</textarea></div><div class="g2"><button class="btn" id="rSh">' + D.ic('share') + 'Share card</button><button class="btn ghost" id="rDel">' + D.ic('trash') + 'Delete</button></div><div style="height:30px"></div></div></div>';
      api.body.innerHTML = h;
      if (r.trace && r.trace.length > 3) {
        const T = r.trace, mph = D.S.settings.units !== 'metric';
        D.ui.chart(api.body.querySelector('#chS'), [{ pts: T.map(p => [p[0], D.fmt.spd(p[1])]), col: 'var(--acc)', w: 2.2, fill: true }], { h: 170, fx: x => x.toFixed(0) + 's' });
        const acc = []; for (let i = 2; i < T.length; i++) { const dt = T[i][0] - T[i - 2][0]; if (dt > 0) acc.push([T[i - 1][0], (T[i][1] - T[i - 2][1]) / dt / 9.81]); }
        D.ui.chart(api.body.querySelector('#chA'), [{ pts: acc, col: 'var(--ink2)', w: 1.8 }], { h: 130, fx: x => x.toFixed(0) + 's', y0: Math.min(0, ...acc.map(a => a[1])) });
        const e = api.body.querySelector('#chE'); if (e) D.ui.chart(e, [{ pts: T.filter(p => p[3] != null).map(p => [p[2], p[3]]), col: 'var(--green)', w: 1.8 }], { h: 120, tight: true, fx: x => Math.round(x) + 'm' });
        void mph;
      }
      api.body.querySelector('#rN').onchange = e => { r.notes = e.target.value; D.save(); };
      api.body.querySelector('#rSh').onclick = () => { const mm = mainOf(r); D.ui.shareCard({ kick: (mm ? mm.T.n : 'RUN').toUpperCase() + ' · ' + src.n.toUpperCase(), title: car ? D.st.carName(car) : 'Run', sub: [bn ? bn.name + ' build' : null, r.venue].filter(Boolean).join(' · '), car, badge: r.demo ? 'DEMO DATA' : 'UNVERIFIED', badgeCol: r.demo ? '#ffb340' : null, stats: rows.filter(T => !r.results[T.id].lift).slice(0, 3).map(T => [P().fmtRes(r.results[T.id], T), T.n]), foot: (mm ? P().unc(mm.x, mm.T) + ' · ' : '') + (r.conf ? r.conf + ' confidence · ' : '') + 'Recorded on a closed course. ' + src.d }); };
      api.body.querySelector('#rDel').onclick = () => D.confirmSheet({ title: 'Delete this run?', body: 'This cannot be undone.', ok: 'Delete', danger: true }, () => { S.perf = S.perf.filter(x => x.id !== r.id); D.save(); api.close(); });
    } });
  }
  const qrow = (k, v) => '<div class="li"><div class="grow dim">' + k + '</div><div class="v" style="color:var(--ink)">' + v + '</div></div>';

  /* ---------- manual + import ---------- */
  function manualSheet() {
    const car = D.st.car(); if (!car) { D.garage.addCar(); return; }
    const s = D.sheet({ title: 'Enter a time', html: '<p class="dim small" style="margin-top:0">Saved as a manual entry: shown with its source and never mixed with GPS-measured results.</p><div class="field"><label>Test</label><select class="inp" id="qT">' + P().TESTS.filter(T => T.k !== 'brake').map(T => '<option value="' + T.id + '">' + T.n + '</option>').join('') + '</select></div><div class="g2"><div class="field"><label>Time (s)</label><input class="inp" id="qV" inputmode="decimal"></div><div class="field"><label>Date</label><input class="inp" type="date" id="qD" value="' + new Date().toISOString().slice(0, 10) + '"></div></div><div class="field"><label>Measured with</label><input class="inp" id="qW" placeholder="e.g. timeslip, Dragy, VBOX"></div><div class="field"><label>Venue</label><input class="inp" id="qVe"></div><button class="btn block" id="qGo">Save</button>' });
    const g = x => s.body.querySelector(x);
    g('#qGo').onclick = () => { const v = parseFloat(g('#qV').value); if (!(v > 0 && v < 120)) { g('#qV').focus(); return; } const dec = (g('#qV').value.split('.')[1] || '').length;
      D.S.perf.unshift({ id: D.uid(), car: car.id, build: D.st.currentBuild(car).id, t: new Date(g('#qD').value || Date.now()).getTime(), src: 'manual', demo: D.S.demo, venue: g('#qVe').value.trim(), attest: true, results: { [g('#qT').value]: { val: v, u: null, dec: Math.min(3, dec || 1) } }, q: { device: g('#qW').value.trim() }, conf: null, trace: null, verified: false, notes: g('#qW').value.trim() ? 'Measured with ' + g('#qW').value.trim() : '' });
      D.save(); D.ach.check(); s.close(); D.refreshTab(); };
  }
  function importSheet() {
    const car = D.st.car(); if (!car) { D.garage.addCar(); return; }
    const s = D.sheet({ title: 'Import a speed log', full: true, html: '<p class="dim small" style="margin-top:0">Paste CSV rows of <b>time, speed</b> (optional third column: altitude in m), one launch from a standstill. Many performance meters can export this. DRIVE calculates the results itself and labels them as imported.</p><div class="field"><label>Speed unit</label><div class="seg" id="iU"><button data-u="mph" class="on">mph</button><button data-u="kmh">km/h</button><button data-u="ms">m/s</button></div></div><div class="field"><label>CSV</label><textarea class="inp" id="iT" rows="8" style="height:auto;padding:12px 14px;font-family:ui-monospace,monospace;font-size:13px" placeholder="0.0,0\n0.1,0.4\n0.2,1.1\n…"></textarea></div><div class="field"><label>Venue</label><input class="inp" id="iV"></div><div id="iMsg"></div><button class="btn block" id="iGo">Analyse & save</button>' });
    let unit = 'mph'; s.body.querySelectorAll('#iU button').forEach(b => b.onclick = () => { unit = b.dataset.u; s.body.querySelectorAll('#iU button').forEach(x => x.classList.toggle('on', x === b)); });
    s.body.querySelector('#iGo').onclick = () => {
      const rows = P().parseCSV(s.body.querySelector('#iT').value, unit), msg = s.body.querySelector('#iMsg');
      if (!rows) { msg.innerHTML = '<div class="note warn" style="margin-bottom:12px">' + D.ic('warn') + '<span>Could not read at least 4 rows of numbers.</span></div>'; return; }
      const an = P().analyze(rows.map(r => ({ t: r.t, spd: r.spd, alt: r.alt, acc: 2 })), { rollout: D.S.settings.rollout });
      if (an.error || !Object.keys(an.results).length) { msg.innerHTML = '<div class="note warn" style="margin-bottom:12px">' + D.ic('warn') + '<span>' + esc(an.error || 'No test thresholds were reached in this log.') + '</span></div>'; return; }
      const rec = { id: D.uid(), car: car.id, build: D.st.currentBuild(car).id, t: Date.now(), src: 'import', demo: D.S.demo, venue: s.body.querySelector('#iV').value.trim(), attest: true, results: an.results, q: an.q, conf: an.conf, trace: an.trace, verified: false, notes: '' };
      D.S.perf.unshift(rec); D.save(); D.ach.check(); s.close(); D.refreshTab(); openRun(rec.id);
    };
  }

  /* ---------- rankings ---------- */
  const METRICS = [
    { id: 'z60', n: '0–60 mph', f: v => v.z60, low: true, fmt: x => x.toFixed(1) + ' s', note: 'Manufacturer claim' },
    { id: 'qm', n: '¼ mile', f: v => v.qm, low: true, fmt: x => x.toFixed(2) + ' s', note: 'Manufacturer claim' },
    { id: 'hp', n: 'Power', f: v => v.hp, fmt: x => D.fmt.n(x) + ' hp', note: 'Manufacturer rating' },
    { id: 'tq', n: 'Torque', f: v => v.tq, fmt: x => D.fmt.n(x) + ' lb-ft', note: 'Manufacturer rating' },
    { id: 'hpt', n: 'Power / weight', f: v => v.hp && v.lb ? v.hp / (v.lb / 2000) : null, fmt: x => Math.round(x) + ' hp/ton', note: 'Derived from rated power and curb weight' },
    { id: 'lb', n: 'Lightest', f: v => v.lb, low: true, fmt: x => D.fmt.n(x) + ' lb', note: 'Curb weight (some estimated)' },
    { id: 'top', n: 'Top speed', f: v => v.top, fmt: x => x + ' mph', note: 'Claim; many are electronically limited' },
    { id: 'mpg', n: 'Efficiency', f: v => v.mpg, fmt: x => x + ' mpg', note: 'EPA combined' },
    { id: 'msrp', n: 'Original MSRP', f: v => v.msrp, fmt: x => D.fmt.money(x), note: 'Approximate US base price in its launch year (USD), not today\'s value' },
    { id: 'hpk', n: 'Power per dollar', f: v => v.hp && v.msrp ? v.hp / (v.msrp / 1000) : null, fmt: x => x.toFixed(1) + ' hp/$1k', note: 'Calculated by DRIVE from rated power and original MSRP' }
  ];
  const PRESETS = [['Quickest AWD', { m: 'z60', drive: 'awd' }], ['Best power-to-weight', { m: 'hpt' }], ['Most efficient', { m: 'mpg' }], ['Lightest', { m: 'lb' }], ['Most torque', { m: 'tq' }]];
  const RK = { m: 'z60', cls: 'All', drive: 'all', q: '', src: 'ref', em: 'comb', make: '', yr: '' };
  function rankView(el) {
    const top = '<div class="seg" id="rkS" style="margin-bottom:12px"><button data-s="ref" class="' + (RK.src === 'ref' ? 'on' : '') + '">Performance</button><button data-s="epa" class="' + (RK.src === 'epa' ? 'on' : '') + '">Economy & range</button></div>';
    if (RK.src === 'epa') {
      el.innerHTML = top + '<div class="chips bleed" style="margin-bottom:10px">' + D.cat.EM.map(m => '<button class="chip' + (RK.em === m.id ? ' on' : '') + '" data-em="' + m.id + '">' + m.n + '</button>').join('') + '</div><div id="rkE"></div>';
      el.querySelectorAll('#rkS [data-s]').forEach(b => b.onclick = () => { RK.src = b.dataset.s; rankView(el); });
      el.querySelectorAll('[data-em]').forEach(b => b.onclick = () => { RK.em = b.dataset.em; rankView(el); });
      D.cat.epaRankView(el.querySelector('#rkE'), RK.em);
      return;
    }
    rankRef(el, top);
  }
  function rankRef(el, top) {
    const M = METRICS.find(x => x.id === RK.m);
    let L = D.VEH.filter(v => M.f(v) != null);
    if (RK.cls !== 'All') L = L.filter(v => v.cls === RK.cls);
    if (RK.make) L = L.filter(v => v.make === RK.make);
    if (RK.yr) L = L.filter(v => +RK.yr >= v.yrs[0] && +RK.yr <= v.yrs[1]);
    if (RK.drive === 'awd') L = L.filter(v => v.awd); else if (RK.drive === 'rwd') L = L.filter(v => /RWD/.test(v.drive)); else if (RK.drive === 'fwd') L = L.filter(v => /FWD/.test(v.drive));
    L.sort((a, b) => M.low ? M.f(a) - M.f(b) : M.f(b) - M.f(a));
    const mine = new Set(D.S.cars.map(c => c.vid));
    let h = top + '<div class="chips bleed" style="margin-bottom:10px">' + PRESETS.map(([n, p]) => '<button class="chip" data-pre="' + n + '">' + n + '</button>').join('') + '</div>';
    h += '<div class="row" style="gap:8px;margin-bottom:8px"><select class="inp" id="rkM" style="height:40px;flex:1">' + METRICS.map(m => '<option value="' + m.id + '"' + (m.id === RK.m ? ' selected' : '') + '>' + m.n + '</option>').join('') + '</select><select class="inp" id="rkC" style="height:40px;flex:1"><option>All</option>' + D.CLASSES.map(c => '<option' + (c === RK.cls ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></div>';
    h += '<div class="row" style="gap:8px;margin-bottom:8px"><select class="inp" id="rkMk" style="height:40px;flex:1"><option value="">Any make</option>' + D.MAKES.map(m => '<option' + (RK.make === m ? ' selected' : '') + '>' + esc(m) + '</option>').join('') + '</select><select class="inp" id="rkY" style="height:40px;flex:1"><option value="">Any year</option>' + Array.from({ length: NOWY - 1985 }, (_, i) => NOWY - i).map(y => '<option' + (+RK.yr === y ? ' selected' : '') + '>' + y + '</option>').join('') + '</select></div>';
    h += '<div class="seg" id="rkD" style="margin-bottom:14px">' + [['all', 'All'], ['awd', 'AWD'], ['rwd', 'RWD'], ['fwd', 'FWD']].map(([k, n]) => '<button data-d="' + k + '" class="' + (RK.drive === k ? 'on' : '') + '">' + n + '</button>').join('') + '</div>';
    const myCar = D.st.car(), mv = myCar && D.st.carSpec(myCar);
    if (myCar && myCar.cfg && myCar.cfg.c) h += '<div id="rkMine"></div>';
    if (mv && M.f(mv) != null) { const all = D.VEH.filter(v => M.f(v) != null); const better = all.filter(v => M.low ? M.f(v) > M.f(mv) : M.f(v) < M.f(mv)).length; h += '<div class="note" style="margin-bottom:12px">' + D.ic('target') + '<span>Your ' + esc(D.st.carName(myCar, true)) + ' (' + M.fmt(M.f(mv)) + ') beats ' + Math.round(better / all.length * 100) + '% of the ' + all.length + ' cars in the database on ' + M.n.toLowerCase() + '.</span></div>'; }
    h += L.slice(0, 40).map((v, i) => '<button class="rk' + (mine.has(v.id) ? ' me' : '') + '" data-act="openVeh" data-id="' + v.id + '"><span class="p">' + (i + 1) + '</span>' + D.ui.carImg({ vid: v.id, cls: 'thumb', label: false }) + '<div class="grow"><div style="font-weight:650;font-size:14.5px">' + esc(v.make + ' ' + v.model) + '</div><div class="tiny dim">' + esc([v.trim !== 'Base' ? v.trim : null, v.yrs[0] === v.yrs[1] ? v.yrs[0] : v.yrs[0] + '–' + v.yrs[1]].filter(Boolean).join(' · ')) + '</div></div><span class="val">' + M.fmt(M.f(v)) + '</span></button>').join('');
    h += '<p class="tiny dim3" style="margin:14px 0 0">' + esc(M.note) + '. ' + L.length + ' eligible records from the DRIVE reference sheet, a curated set of ' + D.VEH.length + ' mostly performance-focused models (not the full catalog; most catalog records have no published performance figures). Owner-measured leaderboards need DRIVE accounts and verified results, so they aren\'t live yet.</p>';
    el.innerHTML = h;
    el.querySelector('#rkM').onchange = e => { RK.m = e.target.value; rankView(el); };
    if (el.querySelector('#rkMine')) D.cat.myRank(myCar).then(G => { const box = el.querySelector('#rkMine'); if (!box || !G || !G.length) return; box.innerHTML = '<div class="note" style="margin-bottom:12px">' + D.ic('target') + '<span><b>Your ' + esc(D.st.carName(myCar)) + '</b> on EPA economy (' + D.fmt.econ(G[0].val, G[0].mpge) + '): ' + G.map(g => '#' + g.pos + ' of ' + g.count + ' ' + esc(g.n.toLowerCase())).join(' · ') + '.</span></div>'; }).catch(() => { });
    el.querySelector('#rkMk').onchange = e => { RK.make = e.target.value; rankView(el); };
    el.querySelector('#rkY').onchange = e => { RK.yr = e.target.value; rankView(el); };
    el.querySelectorAll('#rkS [data-s]').forEach(b => b.onclick = () => { RK.src = b.dataset.s; rankView(el); });
    el.querySelector('#rkC').onchange = e => { RK.cls = e.target.value; rankView(el); };
    el.querySelectorAll('#rkD button').forEach(b => b.onclick = () => { RK.drive = b.dataset.d; rankView(el); });
    el.querySelectorAll('[data-pre]').forEach(b => b.onclick = () => { const p = PRESETS.find(x => x[0] === b.dataset.pre)[1]; RK.m = p.m; RK.drive = p.drive || 'all'; RK.cls = 'All'; rankView(el); });
  }
  function pctile(v, M) { const all = D.VEH.filter(x => M.f(x) != null); const val = M.f(v); if (val == null) return null; const worse = all.filter(x => M.low ? M.f(x) > val : M.f(x) < val).length; return Math.round(worse / Math.max(1, all.length - 1) * 100); }
  function vehPage(vid) {
    const v = D.vById(vid); if (!v) return;
    D.ui.push({ title: '', over: true, render: api => {
      let h = '<div class="hero">' + D.ui.carImg({ vid, credit: true, eager: true }) + '<div class="cap"><div class="y">' + esc([v.yrs[0] === v.yrs[1] ? v.yrs[0] : v.yrs[0] + '–' + v.yrs[1], v.gen, v.cls].filter(Boolean).join(' · ')) + '</div><h1>' + esc(v.make + ' ' + v.model) + '</h1><div class="tr">' + esc(v.trim !== 'Base' ? v.trim : '') + '</div></div></div><div class="' + W + '">';
      h += '<div class="stats" style="--n:3;margin-top:18px"><div><b>' + (v.hp || '—') + '<small>hp</small></b><span>Rated power</span></div><div><b>' + (v.z60 != null ? v.z60 : '—') + '<small>s</small></b><span>0–' + (v.z62 ? '62' : '60') + ' claim</span></div><div><b>' + (v.lb ? D.fmt.n(v.lb) : '—') + '<small>lb</small></b><span>Curb weight' + ((v.est || []).includes('lb') ? ' (est.)' : '') + '</span></div></div>';
      if (v.prod) h += '<p class="dim small" style="margin:16px 0 0">' + esc(v.prod) + '</p>';
      h += '<div class="sec"><div class="sech"><h2>Claims vs tests</h2></div><div class="list">' + qrow('0–60 mph · maker', v.z60 != null ? v.z60 + ' s' + (v.z62 ? ' (0–62)' : '') : '—') + qrow('0–60 mph · independent', v.tested && v.tested.z60 ? v.tested.z60 + ' s' : '<span class="dim">No test on file</span>') + qrow('¼ mile · maker', v.qm ? v.qm + ' s' : '—') + qrow('¼ mile · independent', v.tested && v.tested.qm ? v.tested.qm + ' s' : '<span class="dim">No test on file</span>') + '</div>' + (v.tested ? '<p class="tiny dim3" style="margin:8px 2px 0">' + esc(v.tested.src) + '</p>' : '') + '</div>';
      h += '<div class="sec"><div class="sech"><h2>Against the database</h2></div>' + METRICS.filter(M => M.f(v) != null && ['z60', 'hp', 'hpt', 'lb', 'mpg'].includes(M.id)).map(M => { const p = pctile(v, M); return '<div class="pct"><span>' + M.n + ' · ' + M.fmt(M.f(v)) + '</span><b>' + p + '<small style="font-size:12px;color:var(--ink2)">th pct</small></b><div class="bar"><i style="width:' + p + '%"></i></div></div>'; }).join('') + '</div>';
      h += '<div class="g2" style="margin:24px 0 30px"><button class="btn" id="vCmp">' + D.ic('swap') + 'Compare</button><button class="btn ghost" id="vSpec">Full specs</button></div></div>';
      api.body.innerHTML = h;
      api.body.querySelector('#vCmp').onclick = () => { if (!CMP.includes(vid)) { CMP.push(vid); if (CMP.length > 4) CMP.shift(); } view = 'cmp'; D.ui.popAll(); D.go('perf'); };
      api.body.querySelector('#vSpec').onclick = () => D.garage.carPage ? specFor(v) : null;
    } });
  }
  function specFor(v) {
    D.ui.push({ title: 'Specifications', render: api => {
      const F = [['Engine', v.engine], ['Displacement', v.disp ? v.disp + ' L' : null], ['Power', v.hp ? v.hp + ' hp' : null], ['Torque', v.tq ? v.tq + ' lb-ft' : null], ['Transmission', v.trans], ['Drivetrain', v.drive], ['Curb weight', v.lb ? D.fmt.n(v.lb) + ' lb' + ((v.est || []).includes('lb') ? ' (est.)' : '') : null], ['Top speed', v.top ? v.top + ' mph' + (v.lim ? ' (limited)' : '') : null], ['EPA combined', v.mpg ? v.mpg + ' mpg' : null], ['Fuel', v.fuel], ['Country', v.country], ['Base price at launch (US)', v.msrp ? '≈ ' + D.fmt.money(v.msrp) : null]];
      api.body.innerHTML = '<div class="' + W + '"><div class="list" style="margin-top:6px">' + F.filter(x => x[1] != null).map(([k, x]) => qrow(k, esc(x))).join('') + '</div><p class="tiny dim3" style="margin:10px 2px 30px">Manufacturer figures for the listed configuration. Varies by market, year and options.</p></div>';
    } });
  }

  /* ---------- compare ---------- */
  const CMP = [];
  const COLS = ['#3b82ff', '#f5f6f8', '#ff9f0a', '#30d158'];
  function cmpView(el) {
    const mine = D.st.car();
    if (!CMP.length) { if (mine && mine.vid) CMP.push(mine.vid); ['bmw-m3c-g80', 'amg-c63s-w205'].forEach(id => { if (CMP.length < 3 && D.vById(id) && !CMP.includes(id)) CMP.push(id); }); if (CMP.length < 2) CMP.push(D.VEH[0].id); }
    const V = CMP.map(D.vById).filter(Boolean);
    let h = '<div class="rail" style="margin-bottom:18px">' + V.map((v, i) => '<div style="width:150px"><div style="position:relative">' + D.ui.carImg({ vid: v.id, cls: 'thumb', label: false }).replace('class="ph-img', 'style="width:150px;height:96px;border-radius:12px;border-bottom:3px solid ' + COLS[i] + '" class="ph-img') + '<button class="ibtn sm glass" data-rm="' + v.id + '" style="position:absolute;top:6px;right:6px" aria-label="Remove">' + D.ic('close') + '</button></div><div style="font-weight:650;font-size:13.5px;margin-top:8px">' + esc(v.make + ' ' + v.model) + '</div><div class="tiny dim">' + esc(v.trim !== 'Base' ? v.trim : v.gen || '') + '</div></div>').join('') + (V.length < 4 ? '<button class="addcar" id="cAdd" style="width:110px;height:96px"><span>' + D.ic('plus') + 'Add</span></button>' : '') + '</div>';
    const rowsM = METRICS.filter(M => ['hp', 'tq', 'z60', 'qm', 'hpt', 'lb', 'mpg'].includes(M.id));
    rowsM.forEach(M => {
      const vals = V.map(v => M.f(v)); if (vals.every(x => x == null)) return;
      const mx = Math.max(...vals.filter(x => x != null));
      const bestV = M.low ? Math.min(...vals.filter(x => x != null)) : mx;
      h += '<div style="margin-bottom:16px"><div class="kick" style="margin-bottom:6px">' + M.n.toUpperCase() + '</div><div class="bars">' + V.map((v, i) => { const x = vals[i]; return '<div class="b"><span class="small" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(v.model) + '</span>' + (x == null ? '<span class="dim3 small">Not published</span>' : '<i style="width:' + (x / mx * 100) + '%;background:' + COLS[i] + ';opacity:' + (x === bestV ? 1 : .55) + '"></i>') + '<span class="v">' + (x == null ? '—' : M.fmt(x)) + '</span></div>'; }).join('') + '</div></div>';
    });
    h += '<div class="sec" style="margin-top:18px"><div class="sech"><h2>Modeled acceleration</h2></div><div id="cmCh"></div><p class="tiny dim3" style="margin:6px 0 0">A physics model calibrated to each car\'s published 0–60 claim and rated power. It illustrates how the cars might pull, and is not a measurement. Cars without a published power figure are left out.</p></div>';
    if (mine && mine.vid) {
      const mv = D.vById(mine.vid);
      h += '<div class="sec"><div class="sech"><h2>Your car vs the world</h2></div><p class="small dim" style="margin:-4px 0 6px">Your ' + esc(D.st.carName(mine)) + ' against all ' + D.VEH.length + ' cars in the reference database (factory figures).</p>' + METRICS.filter(M => M.f(mv) != null && ['z60', 'hp', 'hpt', 'tq', 'mpg'].includes(M.id)).map(M => { const p = pctile(mv, M); return '<div class="pct"><span>' + M.n + ' · ' + M.fmt(M.f(mv)) + '</span><b>' + p + '<small style="font-size:12px;color:var(--ink2)">th pct</small></b><div class="bar"><i style="width:' + p + '%"></i></div></div>'; }).join('') + '</div>';
    }
    el.innerHTML = h;
    el.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { CMP.splice(CMP.indexOf(b.dataset.rm), 1); if (!CMP.length) CMP.push(V.find(v => v.id !== b.dataset.rm).id); cmpView(el); });
    const add = el.querySelector('#cAdd'); if (add) add.onclick = () => pickVeh(id => { if (!CMP.includes(id)) CMP.push(id); cmpView(el); });
    const series = V.map((v, i) => { if (!v.hp || !v.z60) return null; try { const tr = D.phys.trace(D.phys.model(v), 1e9, 14); return { pts: tr.filter((_, k) => k % 6 === 0).map((p, k) => [k * 0.1, D.fmt.spd(p[1])]), col: COLS[i], w: 2, dash: '5 3' }; } catch (e) { D.err('model', e); return null; } }).filter(Boolean);
    if (series.length) D.ui.chart(el.querySelector('#cmCh'), series, { h: 190, fx: x => x.toFixed(0) + 's' });
  }
  function pickVeh(cb) {
    const s = D.sheet({ title: 'Add a car', full: true, html: '<div class="search"><span>' + D.ic('search') + '</span><input class="inp" id="pvQ" placeholder="Search ' + D.VEH.length + ' models" autocomplete="off"></div><div id="pvR" style="margin-top:12px"></div>' });
    const draw = q => { q = (q || '').toLowerCase(); const L = D.VEH.filter(v => (v.make + ' ' + v.model + ' ' + v.trim).toLowerCase().includes(q)).slice(0, 40); const r = s.body.querySelector('#pvR'); r.innerHTML = L.map(v => '<button class="vpick" data-v="' + v.id + '">' + D.ui.carImg({ vid: v.id, cls: 'thumb', label: false }) + '<div class="grow"><div style="font-weight:650">' + esc(v.make + ' ' + v.model) + '</div><div class="small dim">' + esc([v.trim !== 'Base' ? v.trim : null, v.yrs[1]].filter(Boolean).join(' · ')) + '</div></div></button>').join(''); r.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { s.close(); cb(b.dataset.v); }); };
    s.body.querySelector('#pvQ').oninput = e => draw(e.target.value); draw('');
  }

  /* ---------- devices ---------- */
  function devView(el) {
    const cap = D.gps.capability();
    const D_ = [
      ['locate', 'Phone GPS', cap.ok === true ? 'Available' : 'Needs hosted app', cap.ok === true ? 'ok' : 'warn', 'Built in. About 1 Hz in a browser. Used for drives and timing with stated uncertainty.'],
      ['sat', 'External GNSS receiver (10–25 Hz)', 'Native app required', '', 'High-rate Bluetooth receivers need a native iOS app. Safari on iPhone does not support Web Bluetooth.'],
      ['gauge', 'OBD-II adapter', 'Native app required', '', 'Bluetooth LE adapters using standard OBD-II PIDs (RPM, coolant, speed, throttle). Until one is connected, drive mode shows these as unavailable.'],
      ['upload', 'Performance meter logs', 'Import', 'ok', 'If your meter\'s own app can export time and speed as CSV, import it under My runs. DRIVE uses only documented exports.'],
      ['car', 'Manufacturer connected-car services', 'Not supported', '', 'Requires official partner programs. DRIVE does not use unofficial or reverse-engineered access.'],
      ['drive', 'Apple CarPlay', 'Native app required', '', 'CarPlay needs a native app and Apple\'s approval for the driving category.']
    ];
    el.innerHTML = '<div class="list">' + D_.map(([i, n, st, cl, d]) => '<div class="li" style="align-items:flex-start"><div class="lic">' + D.ic(i) + '</div><div class="grow"><div class="row sb"><div class="t">' + n + '</div><span class="badge ' + cl + '">' + st + '</span></div><div class="s" style="margin-top:4px">' + d + '</div></div></div>').join('') + '</div><p class="tiny dim3" style="margin:12px 2px 0">Live vehicle data is shown only when a connected source provides it. Nothing on this list is simulated.</p>';
  }

  D.on('perfSession', sessionPage);
  D.on('goPerf', () => { view = 'runs'; D.go('perf'); });
  D.on('openRun', t => openRun(t.dataset.id));
  D.on('openVeh', t => vehPage(t.dataset.id));
  D.on('perfManual', manualSheet);
  D.on('perfImport', importSheet);
  D.perfUI = { render, openRun, vehPage, setView: v => { view = v; }, devView };
})(window.D);
