/* DRIVE — Profile ("automotive passport"), trips & recaps, settings, privacy, data */
(function (D) {
  'use strict';
  const esc = s => D.esc(s);
  const W = 'wrapx';
  const row = (k, v) => '<div class="li"><div class="grow dim">' + k + '</div><div class="v" style="color:var(--ink)">' + v + '</div></div>';

  /* ================= trips ================= */
  // Route as it would be shared: start and end trimmed, and anything inside the home zone removed.
  function shareLine(t) {
    const S = D.S, pts = D.geo.decode(t.poly), r = S.privacy.homeZone.r || 400, hz = S.privacy.homeZone;
    let a = 0, b = pts.length - 1, d = 0;
    while (a < b && d < r) { d += D.geo.dist(pts[a], pts[a + 1]); a++; }
    d = 0; while (b > a && d < r) { d += D.geo.dist(pts[b], pts[b - 1]); b--; }
    let out = pts.slice(a, b + 1);
    if (hz.on && hz.lat != null) out = out.filter(p => D.geo.dist(p, hz) > hz.r);
    return out.length > 1 ? out : [];
  }
  function tripPage(id) {
    let M = null;
    D.ui.push({ title: 'Drive', onClose: () => { if (M) { M.destroy(); M = null; } }, render: async api => {
      const S = D.S, t = S.trips.find(x => x.id === id); if (!t) { api.close(); return; }
      const car = D.st.car(t.car), q = t.q || {}, pts = D.geo.decode(t.poly);
      const maxS = t.spdProfile && t.spdProfile.length ? Math.max(...t.spdProfile) : null;
      let h = '<div style="position:relative;height:300px;margin-top:-4px" id="tMap"></div><div class="' + W + '">';
      if (t.demo) h += '<div class="note warn" style="margin:14px 0 0">' + D.ic('warn') + '<span>Demo drive: a sample GPS log replayed through the recorder in a fictional region. Not a real trip.</span></div>';
      h += '<div style="margin-top:18px"><div class="kick">' + esc(D.f2.dayS(t.t0).toUpperCase() + ' · ' + D.f2.timeS(t.t0) + '–' + D.f2.timeS(t.t1)) + '</div><h2 style="font:700 26px/1.12 var(--ui);letter-spacing:-.02em;margin:6px 0 4px">' + esc(t.name) + (t.fav ? ' <span style="color:var(--amber)">★</span>' : '') + '</h2><div class="small dim">' + esc([car ? D.st.carName(car) : null, t.convoy ? 'Convoy · ' + t.convoy : null].filter(Boolean).join(' · ')) + '</div></div>';
      h += '<div class="stats" style="--n:3;margin-top:20px"><div><b>' + D.fmt.dist(t.dist, 1) + '<small>' + D.fmt.du() + '</small></b><span>Distance</span></div><div><b>' + D.f2.dur(t.moving) + '</b><span>Moving time</span></div><div><b>' + (t.moving > 0 ? Math.round(D.fmt.spd(t.dist / t.moving)) : '—') + '<small>' + D.fmt.su() + '</small></b><span>Avg moving</span></div></div>';
      h += '<div class="stats" style="--n:3;margin-top:16px"><div><b>' + D.f2.elevS(t.gain) + '</b><span>Climbed</span></div><div><b>' + t.stops + '</b><span>Stops · ' + D.f2.dur(t.stopped) + '</span></div><div><b>' + D.fmt.dist(t.newDist, 1) + '<small>' + D.fmt.du() + '</small></b><span>New roads</span></div></div>';
      if (t.spdProfile && t.spdProfile.length > 3) h += '<div class="sec"><div class="sech"><h2>Speed</h2><span class="dim small">GPS · max ' + Math.round(D.fmt.spd(maxS)) + ' ' + D.fmt.su() + '</span></div><div id="tSp"></div></div>';
      h += '<div class="sec"><div class="sech"><h2>Details</h2></div><div class="list">' +
        row('Total time', D.f2.dur((t.t1 - t.t0) / 1000)) + (t.altMin != null ? row('Altitude', D.f2.elevS(t.altMin) + ' – ' + D.f2.elevS(t.altMax)) : '') + row('Descended', D.f2.elevS(t.loss || 0)) +
        row('Fuel estimate', t.fuelEst != null ? (D.S.settings.units === 'metric' ? (t.fuelEst * 3.785).toFixed(1) + ' L' : t.fuelEst.toFixed(2) + ' gal') + ' <span class="src">EST.</span>' : '<span class="dim">Not available</span>') +
        (t.dest ? row('Destination', esc(t.dest)) : '') + '</div>' + (t.fuelBasis ? '<p class="tiny dim3" style="margin:8px 2px 0">' + esc(t.fuelBasis) + '</p>' : '') + '</div>';
      h += '<div class="sec"><div class="sech"><h2>GPS quality</h2></div><div class="list">' + row('Source', t.demo ? 'Demo replay' : 'Phone GPS') + row('Fixes used', D.fmt.n(q.fixes || 0)) + row('Avg accuracy', q.accAvg != null ? '± ' + q.accAvg + ' m' : '—') + row('Rejected as unreliable', (q.rejAcc || 0) + ' inaccurate · ' + (q.rejJump || 0) + ' jumps') + row('Signal gaps', (q.gaps || 0) + (q.gapSec ? ' · ' + D.f2.dur(q.gapSec) : '')) + (q.bridged ? row('Distance bridged across gaps', D.fmt.dist(q.bridged, 2) + ' ' + D.fmt.du()) : '') + (q.backgrounded ? row('App in background', q.backgrounded + '×') : '') + '</div>' + (t.interrupted ? '<div class="note warn" style="margin-top:10px">' + D.ic('warn') + '<span>GPS was interrupted during this drive (screen locked, app switched or signal lost). Distance across gaps is estimated in a straight line.</span></div>' : '') + '</div>';
      h += '<div class="sec"><div class="field"><label>Name</label><input class="inp" id="tName" value="' + esc(t.name) + '"></div><div class="field"><label>Notes</label><textarea class="inp" id="tNotes" rows="2" style="height:auto;padding:12px 14px">' + esc(t.notes || '') + '</textarea></div>' +
        (S.cars.length > 1 ? '<div class="field"><label>Vehicle</label><select class="inp" id="tCar">' + S.cars.map(c => '<option value="' + c.id + '"' + (c.id === t.car ? ' selected' : '') + '>' + esc(D.st.carName(c)) + '</option>').join('') + '</select></div>' : '') +
        '<div class="g3"><button class="btn ghost" id="tFav">' + D.ic('star') + (t.fav ? 'Saved' : 'Favorite') + '</button><button class="btn ghost" id="tShare">' + D.ic('share') + 'Card</button><button class="btn ghost" id="tPost">' + D.ic('community') + 'Post</button></div><button class="btn line block" id="tDel" style="margin:12px 0 30px;color:var(--red)">' + D.ic('trash') + 'Delete drive</button></div></div>';
      api.body.innerHTML = h;
      const $ = s => api.body.querySelector(s);
      if (t.spdProfile && t.spdProfile.length > 3) { const n = t.spdProfile.length, dur = (t.t1 - t.t0) / 60000; D.ui.chart($('#tSp'), [{ pts: t.spdProfile.map((v, i) => [i / (n - 1) * dur, D.fmt.spd(v)]), col: 'var(--acc)', w: 2, fill: true }], { h: 140, fx: x => Math.round(x) + 'm' }); }
      $('#tName').onchange = e => { t.name = e.target.value.trim() || t.name; D.save(); };
      $('#tNotes').onchange = e => { t.notes = e.target.value; D.save(); };
      if ($('#tCar')) $('#tCar').onchange = e => { const old = D.st.car(t.car), nw = D.st.car(e.target.value); if (old) old.trackedMi = Math.max(0, (old.trackedMi || 0) - t.dist / 1609.344); if (nw) nw.trackedMi = (nw.trackedMi || 0) + t.dist / 1609.344; t.car = e.target.value; D.save(); api.refresh(); };
      $('#tFav').onclick = () => { t.fav = !t.fav; D.save(); api.refresh(); };
      $('#tShare').onclick = () => share(t);
      $('#tPost').onclick = () => { S.posts.unshift({ id: D.uid(), t: Date.now(), kind: 'trip', text: '', trip: t.id, car: t.car }); D.save(); D.toast('Posted to your activity (on this device)', 'check'); };
      $('#tDel').onclick = () => D.confirmSheet({ title: 'Delete this drive?', body: 'Its route and stats are removed. Roads it explored stay counted.', ok: 'Delete', danger: true }, () => { const c = D.st.car(t.car); if (c) c.trackedMi = Math.max(0, (c.trackedMi || 0) - t.dist / 1609.344); S.trips = S.trips.filter(x => x.id !== t.id); D.save(); api.close(); D.drive.refresh(); });
      // map
      if (M) { M.destroy(); M = null; }
      try { M = await D.mapview.create($('#tMap'), { center: pts[0], zoom: 12 }); M.setData({ lines: [{ pts, color: '#3b82ff', w: 4, op: 1 }], pts: [{ id: 's', lat: pts[0].lat, lon: pts[0].lon, color: '#30d158', label: '' }, { id: 'e', lat: pts[pts.length - 1].lat, lon: pts[pts.length - 1].lon, color: '#ff453a', label: '' }] }); setTimeout(() => M && M.fit(pts, 40), 80); } catch (e) { D.err('trip map', e); }
    } });
  }
  function share(t) {
    const car = D.st.car(t.car), line = shareLine(t);
    D.ui.shareCard({ kick: (t.convoy ? 'CONVOY · ' + t.convoy : D.f2.dayS(t.t0)).toUpperCase(), title: t.name, sub: car ? D.st.carName(car) : '', car, poly: line.length > 1 ? D.geo.encode(line) : null, badge: t.demo ? 'DEMO DATA' : null, badgeCol: '#ffb340',
      stats: [[D.fmt.dist(t.dist, 1) + ' ' + D.fmt.du(), 'distance'], [D.f2.dur(t.moving), 'moving'], [D.f2.elevS(t.gain), 'climbed']], foot: 'Recorded with phone GPS. Route start, end and home zone are hidden.' });
  }
  function allTrips(carId) {
    D.ui.push({ title: 'Driving history', render: api => {
      const S = D.S; let f = carId || 'all';
      const draw = () => {
        const L = S.trips.filter(t => f === 'all' || (f === 'fav' ? t.fav : t.car === f));
        let h = '<div class="' + W + '"><div class="chips" style="margin:4px 0 16px"><button class="chip' + (f === 'all' ? ' on' : '') + '" data-f="all">All</button><button class="chip' + (f === 'fav' ? ' on' : '') + '" data-f="fav">' + D.ic('star') + 'Favorites</button>' + S.cars.map(c => '<button class="chip' + (f === c.id ? ' on' : '') + '" data-f="' + c.id + '">' + esc(D.st.carName(c, true)) + '</button>').join('') + '</div>';
        if (!L.length) h += '<div class="empty">' + D.ic('route') + '<h3>No drives here</h3><p>Recorded drives appear here with their route, stats and GPS quality.</p></div>';
        let mon = '';
        L.forEach(t => { const m = new Date(t.t0).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }); if (m !== mon) { const MT = L.filter(x => new Date(x.t0).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) === m); h += '<div class="row sb" style="margin:18px 0 6px"><div class="kick">' + m.toUpperCase() + '</div><div class="tiny dim">' + MT.length + ' drives · ' + D.fmt.dist(D.st.totals(MT).dist) + ' ' + D.fmt.du() + '</div></div>'; mon = m; } h += D.drive.tripRow(t); });
        api.body.innerHTML = h + '<div style="height:30px"></div></div>';
        api.body.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { f = b.dataset.f; draw(); });
      };
      draw();
    } });
  }

  /* ================= recaps ================= */
  function period(a, b) { const L = D.S.trips.filter(t => t.t0 >= a && t.t0 < b); return { L, tt: D.st.totals(L) }; }
  function recapCard(kick, title, P, id) {
    const longest = P.L.slice().sort((a, b) => b.dist - a.dist)[0];
    return '<button class="recap" data-recap="' + id + '" style="width:300px;text-align:left;flex:none">' + (longest ? D.ui.routeSVG(longest.poly, { w: 200, h: 180, col: 'rgba(255,255,255,.75)', sw: 2 }).replace('<svg', '<svg class="route"') : '') + '<div class="k">' + kick + '</div><h3>' + title + '</h3><div class="stats" style="--n:2;position:relative"><div><b style="color:#fff">' + D.fmt.dist(P.tt.dist) + '<small style="color:rgba(255,255,255,.6)">' + D.fmt.du() + '</small></b><span style="color:rgba(255,255,255,.6)">' + P.L.length + ' drives</span></div><div style="border-color:rgba(255,255,255,.2)"><b style="color:#fff">' + D.fmt.dist(P.tt.newDist) + '<small style="color:rgba(255,255,255,.6)">' + D.fmt.du() + '</small></b><span style="color:rgba(255,255,255,.6)">new roads</span></div></div></button>';
  }
  function yearPage(y) {
    D.ui.push({ title: y + ' in review', render: api => {
      const S = D.S, P = period(new Date(y, 0, 1).getTime(), new Date(y + 1, 0, 1).getTime());
      const months = Array.from({ length: 12 }, (_, m) => period(new Date(y, m, 1).getTime(), new Date(y, m + 1, 1).getTime()).tt.dist);
      const mx = Math.max(1, ...months), longest = P.L.slice().sort((a, b) => b.dist - a.dist)[0];
      const byCar = {}; P.L.forEach(t => byCar[t.car] = (byCar[t.car] || 0) + t.dist); const topCar = D.st.car(Object.keys(byCar).sort((a, b) => byCar[b] - byCar[a])[0]);
      const runs = S.perf.filter(r => new Date(r.t).getFullYear() === y), mods = S.cars.reduce((a, c) => a + (c.mods || []).filter(m => (m.date || '').startsWith(String(y))).length, 0);
      let h = '<div class="' + W + '">' + (S.demo ? '<div class="note warn" style="margin:4px 0 14px">' + D.ic('warn') + '<span>Built from demo data.</span></div>' : '') + '<div class="big num" style="margin-top:10px">' + D.fmt.dist(P.tt.dist) + '<small>' + D.fmt.du() + ' recorded</small></div><div class="stats" style="--n:3;margin-top:20px"><div><b>' + P.L.length + '</b><span>Drives</span></div><div><b>' + Math.round(P.tt.moving / 3600) + '<small>h</small></b><span>Behind the wheel</span></div><div><b>' + D.fmt.dist(P.tt.newDist) + '<small>' + D.fmt.du() + '</small></b><span>New roads</span></div></div>';
      h += '<div class="sec"><div class="sech"><h2>By month</h2></div><div class="wk" style="height:110px">' + months.map((v, i) => '<div><i class="' + (v === mx && v > 0 ? 'on' : '') + '" style="height:' + Math.max(3, v / mx * 80) + 'px"></i><span>' + 'JFMAMJJASOND'[i] + '</span></div>').join('') + '</div></div>';
      h += '<div class="sec"><div class="list">' + (topCar ? row('Most driven', esc(D.st.carName(topCar, true))) : '') + (longest ? row('Longest drive', D.fmt.dist(longest.dist, 1) + ' ' + D.fmt.du()) : '') + row('Climbed', D.f2.elevS(P.tt.gain)) + row('Convoy drives', P.L.filter(t => t.convoy).length) + row('Timed runs', runs.length) + row('Modifications logged', mods) + '</div></div>';
      h += '<button class="btn block" id="yShare" style="margin:24px 0 30px">' + D.ic('share') + 'Share year card</button></div>';
      api.body.innerHTML = h;
      api.body.querySelector('#yShare').onclick = () => D.ui.shareCard({ kick: 'YEAR IN REVIEW', title: y + ' behind the wheel', sub: topCar ? 'Mostly in my ' + D.st.carName(topCar) : '', car: topCar, poly: longest ? D.geo.encode(shareLine(longest)) : null, badge: S.demo ? 'DEMO DATA' : null, badgeCol: '#ffb340', stats: [[D.fmt.dist(P.tt.dist), D.fmt.du() + ' driven'], [P.L.length, 'drives'], [D.fmt.dist(P.tt.newDist), 'new ' + D.fmt.du()]], foot: 'Recorded with DRIVE using phone GPS.' });
    } });
  }

  /* ================= profile tab ================= */
  const PTAB = { t: 'stats' }, got = () => D.ach.MS.filter(m => D.S.miles[m.id]);
  function render() {
    const S = D.S, el = D.$('#scr-profile'), car = D.st.car(), tt = D.st.totals(), X = D.ach.stats();
    const pr = S.profile, now = new Date();
    let h = '<div class="pp-hero' + (pr.banner ? ' bn' : '') + '">' + D.ui.bannerHTML(pr.banner, car) + '</div>';
    h += '<div class="pp-id">' + D.ui.avatar(pr.name || 'Driver', pr.photo, 'lg') + '<div class="grow"><h1>' + esc(pr.name || 'Your passport') + (car && D.verify.level(car) ? ' ' + D.verify.badge(D.verify.level(car), { icon: true }) : '') + '</h1><div class="dim small">' + esc([pr.handle ? '@' + pr.handle : null, car ? 'Drives ' + (/^[aeiou]/i.test(D.st.carName(car, true)) ? 'an ' : 'a ') + D.st.carName(car, true) : null].filter(Boolean).join(' · ')) + '</div></div><button class="ibtn" id="ppEdit" aria-label="Edit profile">' + D.ic('edit') + '</button></div>';
    h += '<div class="' + W + '">' + (S.demo ? '<div style="margin-top:14px"><span class="demo-flag">DEMO PROFILE</span></div>' : '') + (pr.bio ? '<p class="dim" style="margin:14px 0 0">' + esc(pr.bio) + '</p>' : '');
    if (S.trips.length) h += D.ui.streakCard(D.ach.streak());
    const tab = PTAB.t, hasTrips = S.trips.length > 0;
    h += '<div class="seg ptabs" id="pTabs">' + [['stats', 'Stats'], ['miles', 'Milestones · ' + got().length], ['more', 'Settings']].map(([k, n]) => '<button data-ptab="' + k + '" class="' + (tab === k ? 'on' : '') + '">' + n + '</button>').join('') + '</div>';
    const MS = D.ach.MS;
    if (tab === 'stats') {
      if (!hasTrips) h += '<div class="empty sm" style="margin-top:18px">' + D.ic('route') + '<b>No drives yet</b><span>' + (S.cars.length ? 'Record your first drive and your miles, new roads and recaps show up here.' : 'Add your car, then record a drive. Your miles, new roads and recaps show up here.') + '</span><button class="btn sm" data-act="' + (S.cars.length ? 'goDrive' : 'goAddCar') + '" style="margin-top:14px">' + (S.cars.length ? 'Go to Drive' : 'Add your car') + '</button></div>';
      else {
        h += '<div class="stats" style="--n:3;margin-top:20px"><div><b>' + D.fmt.dist(tt.dist) + '<small>' + D.fmt.du() + '</small></b><span>Recorded</span></div><div><b>' + tt.trips + '</b><span>Drives</span></div><div><b>' + D.fmt.dist(tt.newDist) + '<small>' + D.fmt.du() + '</small></b><span>Roads explored</span></div></div>';
        const mP = period(new Date(now.getFullYear(), now.getMonth(), 1).getTime(), Date.now() + 1), yP = period(new Date(now.getFullYear(), 0, 1).getTime(), Date.now() + 1);
        h += '<div class="sec"><div class="sech"><h2>Recaps</h2></div><div class="rail">' + recapCard(now.toLocaleDateString('en-US', { month: 'long' }).toUpperCase(), 'This month', mP, 'month') + recapCard(String(now.getFullYear()), 'Year in review', yP, 'year') + '</div></div>';
      }
      const goals = MS.filter(m => !S.miles[m.id] && m.goal).map(m => ({ m, g: m.goal(X) })).sort((a, b) => b.g[0] / b.g[1] - a.g[0] / a.g[1]).slice(0, 2);
      if (goals.length) h += '<div class="sec"><div class="sech"><h2>Next up</h2><button class="lnk small" data-ptab="miles">All milestones</button></div>' + goals.map(({ m, g }) => '<div class="goal"><div class="row sb"><b>' + esc(m.d) + '</b><span class="small dim num">' + fmtGoal(m.id, g[0]) + ' / ' + fmtGoal(m.id, g[1]) + '</span></div><div class="bar"><i style="width:' + Math.min(100, g[0] / g[1] * 100) + '%"></i></div></div>').join('') + '</div>';
      if (hasTrips) h += '<div class="list" style="margin-top:22px">' + mi('route', 'Driving history', tt.trips + ' drives', 'allTrips') + '</div>';
    } else if (tab === 'miles') {
      const sorted = MS.filter(m => S.miles[m.id]).concat(MS.filter(m => !S.miles[m.id]));
      h += '<p class="small dim" style="margin:16px 2px 0">' + got().length + ' of ' + MS.length + ' earned' + (got().length ? '' : '. Your first one comes with your first recorded drive.') + '</p><div class="ms" style="margin-top:12px">' + sorted.map(m => '<div class="m' + (S.miles[m.id] ? ' got' : '') + '"><div class="md">' + D.ic(MSI[m.id] || 'flag') + '</div><div class="t">' + esc(m.t) + '</div><div class="d">' + (S.miles[m.id] ? D.f2.dateS(S.miles[m.id]) : esc(m.d)) + '</div></div>').join('') + '</div>';
    } else {
      h += '<div class="list" style="margin-top:18px">' + mi('users', 'Live map & friends', D.net.label() + (D.net.profile && D.net.profile.handle ? ' · @' + D.net.profile.handle : ''), 'netPage') + mi('settings', 'Settings', 'Units, appearance, text size', 'pSettings') + mi('shield', 'Privacy', 'Home zone, plate, sharing', 'pPrivacy') + mi('doc', 'Your data', 'Backup, restore, delete', 'pData') + '</div>';
      h += '<div class="list" style="margin-top:14px">' + mi('bt', 'Connected devices', 'GPS, OBD-II, imports', 'pDevices') + mi('info', 'About & limitations', 'What works where', 'pAbout') + '<a class="li" href="privacy.html" target="_blank" rel="noopener"><div class="lic">' + D.ic('doc') + '</div><div class="grow"><div class="t">Privacy policy</div></div>' + D.ic('chev', 'chev') + '</a></div>';
      h += '<div class="list" style="margin-top:14px"><div class="li"><div class="lic">' + D.ic('play') + '</div><div class="grow"><div class="t">Demo mode</div><div class="s">Sample car, trips and runs, clearly labelled. Your own data is untouched.</div></div>' + D.ui.toggle(S.demo, 'id="ppDemo" aria-label="Demo mode"') + '</div></div>';
      h += '<p class="tiny dim3" style="text-align:center;margin:26px 0 10px">DRIVE · <span class="appver">version …</span> · <button class="lnk" data-act="pDiag" style="color:var(--ink3);text-decoration:underline">Diagnostics</button></p>';
    }
    h += '<div style="height:24px"></div></div>';
    el.innerHTML = h;
    el.querySelector('#ppEdit').onclick = editProfile;
    const dm = el.querySelector('#ppDemo'); if (dm) dm.onclick = () => D.setDemo(!S.demo);
    el.querySelectorAll('[data-ptab]').forEach(b => b.onclick = () => { PTAB.t = b.dataset.ptab; render(); const t = el.querySelector('#pTabs'); if (t && el.scrollTop > t.offsetTop) el.scrollTop = t.offsetTop - 60; });
    el.querySelectorAll('[data-recap]').forEach(b => b.onclick = () => b.dataset.recap === 'year' ? yearPage(now.getFullYear()) : monthSheet());
  }
  const MSI = { 'first-drive': 'drive', 'ten-drives': 'route', '100mi': 'road', '1000mi': 'globe', 'roads-25': 'world', climb: 'mountain', garage: 'car', photo: 'camera', 'first-mod': 'wrench', maint: 'check', 'first-run': 'timer', convoy: 'convoy', meet: 'meet', 'streak-3': 'flame', 'streak-7': 'flame', 'streak-30': 'flame' };
  function fmtGoal(id, v) { if (id === 'climb') return D.f2.elevS(v); if (/mi|roads/.test(id)) return D.fmt.n(Math.floor(v)); return Math.floor(v); }
  const mi = (i, t, s, act) => '<button class="li" data-act="' + act + '"><div class="lic">' + D.ic(i) + '</div><div class="grow"><div class="t">' + t + '</div><div class="s">' + s + '</div></div>' + D.ic('chev', 'chev') + '</button>';
  function monthSheet() {
    const now = new Date(), P = period(new Date(now.getFullYear(), now.getMonth(), 1).getTime(), Date.now() + 1), longest = P.L.slice().sort((a, b) => b.dist - a.dist)[0], car = D.st.car();
    D.ui.shareCard({ kick: now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }).toUpperCase(), title: 'My month of driving', sub: car ? D.st.carName(car) : '', car, poly: longest ? D.geo.encode(shareLine(longest)) : null, badge: D.S.demo ? 'DEMO DATA' : null, badgeCol: '#ffb340', stats: [[D.fmt.dist(P.tt.dist), D.fmt.du() + ' driven'], [P.L.length, 'drives'], [D.fmt.dist(P.tt.newDist), 'new ' + D.fmt.du()]], foot: 'Recorded with DRIVE using phone GPS.' });
  }
  function editProfile() {
    const S = D.S, p = S.profile, car = D.st.car(); let photo = p.photo, banner = p.banner || null;
    const s = D.sheet({ title: 'Edit profile', full: true, html: '<div class="epv" id="epV"></div>' +
      '<div class="field"><label>Name</label><input class="inp" id="epN" value="' + esc(p.name) + '"></div><div class="field"><label>Username</label><input class="inp" id="epH" value="' + esc(p.handle) + '" autocapitalize="none" autocorrect="off"></div><div class="field"><label>About</label><input class="inp" id="epB" value="' + esc(p.bio) + '" maxlength="140"></div><div class="field"><label>Favorite brand</label><select class="inp" id="epF"><option value="">—</option>' + D.MAKES.map(m => '<option' + (m === p.favBrand ? ' selected' : '') + '>' + esc(m) + '</option>').join('') + '</select></div>' +
      '<p class="tiny dim3" style="margin:-4px 2px 16px">If you join the live map, your photo and banner are visible to other DRIVE drivers. Don\'t use photos of other people without their OK.</p><button class="btn block" id="epGo">Save</button>' });
    const g = x => s.body.querySelector(x);
    const paint = () => {
      g('#epV').innerHTML = D.ui.bannerHTML(banner, car) + D.ui.avatar(g('#epN') ? g('#epN').value || p.name || 'D' : p.name || 'D', photo, 'lg') +
        '<button class="ebn" id="epBn">' + D.ic('camera') + 'Banner</button><button class="eav" id="epPh" aria-label="Change profile picture">' + D.ic('camera') + '</button>';
      g('#epBn').onclick = bannerSheet; g('#epPh').onclick = photoSheet; g('#epV .av').onclick = photoSheet;
    };
    function photoSheet() {
      const choose = () => D.ui.cropImage({ aspect: 1, round: true, out: [512, 512], title: 'Profile picture' }, u => { photo = u; paint(); });
      if (!photo) return choose();
      const o = D.sheet({ title: 'Profile picture', html: '<div class="list"><button class="li" id="ppC"><div class="lic">' + D.ic('camera') + '</div><div class="grow"><div class="t">Choose a new photo</div></div></button><button class="li" id="ppR"><div class="lic" style="color:var(--red)">' + D.ic('trash') + '</div><div class="grow"><div class="t" style="color:var(--red)">Remove photo</div></div></button></div>' });
      o.body.querySelector('#ppC').onclick = () => { o.close(); choose(); };
      o.body.querySelector('#ppR').onclick = () => { photo = null; o.close(); paint(); };
    }
    function bannerSheet() {
      const cur = banner || 'car', opt = (id, sw, label) => '<button data-b="' + id + '" class="' + (cur === id ? 'on' : '') + '"><span class="sw">' + sw + '</span>' + label + '</button>';
      const o = D.sheet({ title: 'Banner', html: '<p class="dim small" style="margin:0">Shown at the top of your profile and on your card on the live map.</p><div class="bnopts">' +
        opt('upload', D.ic('camera'), 'Your photo') + (banner && /^data:|^https:/.test(banner) ? opt(banner, '<img src="' + esc(banner) + '" alt="" style="width:100%;height:100%;object-fit:cover">', 'Current') : '') +
        opt('car', car ? D.ui.carImg({ car }).replace('class="ph-img', 'style="position:absolute;inset:0" class="ph-img') : D.ic('car'), 'My car') +
        Object.keys(D.ui.BANNERS).map(k => opt('preset:' + k, '<span class="ph-img bnr g-' + k + '" style="position:absolute;inset:0"><i class="bnl"></i></span>', D.ui.BANNERS[k])).join('') + '</div>' });
      o.body.querySelectorAll('[data-b]').forEach(b => b.onclick = () => {
        const v = b.dataset.b; o.close();
        if (v === 'upload') return D.ui.cropImage({ aspect: 16 / 10, out: [1120, 700], q: .82, title: 'Banner' }, u => { banner = u; paint(); });
        banner = v === 'car' ? null : v; paint();
      });
    }
    paint();
    g('#epGo').onclick = () => {
      p.name = g('#epN').value.trim(); p.handle = g('#epH').value.trim().replace(/^@/, '').replace(/[^\w.]/g, '').toLowerCase(); p.bio = g('#epB').value.trim(); p.favBrand = g('#epF').value || null;
      const ch = { photo: photo !== p.photo, banner: banner !== (p.banner || null) }; p.photo = photo; p.banner = banner;
      D.save();
      s.close(); render();
      if (D.net.on()) D.net.syncPics(ch).catch(e => D.toast(esc(e.message), 'warn'));
    };
  }

  /* ================= settings & co ================= */
  function settingsPage() {
    D.ui.push({ title: 'Settings', render: api => {
      const st = D.S.settings;
      const seg = (k, opts) => '<div class="seg" data-seg="' + k + '">' + opts.map(([v, n]) => '<button data-v="' + v + '" class="' + (st[k] === v || (st[k] == null && v === 'auto') ? 'on' : '') + '">' + n + '</button>').join('') + '</div>';
      const tg = (k, t, s) => '<div class="li"><div class="grow"><div class="t">' + t + '</div>' + (s ? '<div class="s">' + s + '</div>' : '') + '</div>' + D.ui.toggle(st[k], 'data-tg="' + k + '"') + '</div>';
      api.body.innerHTML = '<div class="' + W + '"><div class="kick" style="margin:8px 0">UNITS</div>' + seg('units', [['imperial', 'Miles · mph'], ['metric', 'Kilometres · km/h']]) +
        '<div class="ugrid">' + [['powerU', 'Power', ['auto', 'hp', 'PS', 'kW']], ['torqueU', 'Torque', ['auto', 'lb-ft', 'Nm']], ['weightU', 'Weight', ['auto', 'lb', 'kg']], ['econU', 'Economy', ['auto', 'mpg', 'L/100 km', 'km/L']]].map(([k, n, o]) => '<div class="urow"><span>' + n + '</span>' + seg(k, o.map(x => [x, x === 'auto' ? 'Auto' : x])) + '</div>').join('') + '</div>' +
        '<div class="kick" style="margin:22px 0 8px">APPEARANCE</div>' + seg('theme', [['dark', 'Dark'], ['light', 'Light'], ['auto', 'System']]) +
        '<div class="kick" style="margin:22px 0 8px">TEXT SIZE</div>' + seg('textSize', [['auto', 'Auto'], ['1', 'Standard'], ['1.12', 'Large'], ['1.25', 'Larger']]) + '<p class="tiny dim3" style="margin:8px 2px 0">“Auto” follows your iPhone’s Settings → Display &amp; Brightness → Text Size.</p>' +
        (D.bigScreen && D.bigScreen() ? '<div class="kick" style="margin:22px 0 8px">BIG SCREEN VIEW</div><div class="seg" id="deskV">' + [['phone', 'Phone size'], ['full', 'Full window']].map(([v, n]) => { let cur = 'phone'; try { cur = localStorage.getItem('drive-deskview') === 'full' ? 'full' : 'phone'; } catch (e) {} return '<button data-v="' + v + '" class="' + (cur === v ? 'on' : '') + '">' + n + '</button>'; }).join('') + '</div><p class="tiny dim3" style="margin:8px 2px 0">Only on computers. Phones always use the full screen.</p>' : '') +
        '<div class="kick" style="margin:22px 0 8px">NAVIGATION MAP</div>' + seg('navMap', [['auto', 'Auto'], ['day', 'Day'], ['night', 'Night']]) + '<p class="tiny dim3" style="margin:8px 2px 10px">“Auto” uses the light map from 6 am to 7 pm and the dark map at night.</p><div class="list">' + tg('navVoice', 'Spoken directions', 'Reads each turn aloud during navigation.') + '</div>' +
        '<div class="kick" style="margin:22px 0 8px">DRIVE MODE DISPLAY</div>' + seg('cockpit', D.cockpit.THEMES) +
        '<div class="kick" style="margin:22px 0 8px">RECORDING</div><div class="list">' + tg('autoPause', 'Auto-pause when stopped', 'Pauses after 2 minutes stationary and resumes when you move.') + tg('wakeLock', 'Keep screen awake', 'Recording stops if the iPhone locks, so DRIVE asks the screen to stay on.') + tg('autoCockpit', 'Open drive mode on start', '') + tg('geocode', 'Show road names', 'Looks up the road you are on through the Photon geocoder (OpenStreetMap). Sends your position to that service.') + '</div>' +
        '<div class="kick" style="margin:22px 0 8px">FEEDBACK</div><div class="list">' + tg('haptics', 'Haptics', 'Where the browser supports vibration.') + tg('analytics', 'Local usage stats', 'Counts screens you use, stored only on this device for diagnostics.') + '</div><div style="height:30px"></div></div>';
      const dv = api.body.querySelector('#deskV'); if (dv) dv.querySelectorAll('button').forEach(b => b.onclick = () => { try { localStorage.setItem('drive-deskview', b.dataset.v); } catch (e) {} D.applyTheme(); api.refresh(); });
      api.body.querySelectorAll('[data-seg]').forEach(sg => sg.querySelectorAll('button').forEach(b => b.onclick = () => { st[sg.dataset.seg] = b.dataset.v; D.save(); if (sg.dataset.seg === 'theme' || sg.dataset.seg === 'textSize') D.applyTheme(); api.refresh(); }));
      api.body.querySelectorAll('[data-tg]').forEach(b => b.onclick = () => { st[b.dataset.tg] = !st[b.dataset.tg]; D.save(); api.refresh(); });
    }, onClose: () => { D.refreshTab(); D.drive.refresh(); } });
  }
  function privacyPage() {
    D.ui.push({ title: 'Privacy', render: api => {
      const S = D.S, pv = S.privacy, hz = pv.homeZone;
      api.body.innerHTML = '<div class="' + W + '"><p class="dim small" style="margin:6px 0 18px">Everything is stored on this phone. Nothing is published, and DRIVE has no server yet. These settings decide what goes into share cards and posts.</p><div class="kick" style="margin-bottom:8px">HOME ZONE</div><div class="list"><div class="li"><div class="grow"><div class="t">Hide my home area</div><div class="s">' + (hz.lat != null ? 'Set · ' + hz.r + ' m radius' : 'Not set yet') + '</div></div>' + D.ui.toggle(hz.on, 'id="pvHz"') + '</div></div>' +
        '<div class="seg" id="pvR" style="margin:10px 0">' + [200, 400, 800, 1600].map(r => '<button data-r="' + r + '" class="' + (hz.r === r ? 'on' : '') + '">' + (r < 1000 ? r + ' m' : r / 1000 + ' km') + '</button>').join('') + '</div><div class="g2"><button class="btn ghost sm" id="pvHere">Use my location</button><button class="btn ghost sm" id="pvLast"' + (S.trips.length ? '' : ' disabled') + '>Start of last drive</button></div>' + (hz.lat != null ? '<button class="btn line sm block" id="pvClr" style="margin-top:8px">Clear home zone</button>' : '') +
        '<p class="tiny dim3" style="margin:8px 2px 18px">Shared routes always have the first and last ' + hz.r + ' m removed. With a home zone set, anything inside it is removed too.</p>' +
        '<div class="list"><div class="li"><div class="grow"><div class="t">Hide license plates</div><div class="s">Plates are never shared; this also hides them on screen.</div></div>' + D.ui.toggle(pv.hidePlate, 'id="pvPl"') + '</div><div class="li"><div class="grow"><div class="t">Private profile</div><div class="s">There is no public profile yet. When accounts launch, this keeps yours visible only to people you approve.</div></div>' + D.ui.toggle(pv.privateProfile, 'id="pvPr"') + '</div></div>' +
        '<div class="note" style="margin:18px 0 30px">' + D.ic('shield') + '<span>Live location sharing will only ever be opt-in, temporary (one convoy), limited to its members and revocable at any time. It isn\'t available in this build.</span></div></div>';
      const g = x => api.body.querySelector(x);
      g('#pvHz').onclick = () => { hz.on = !hz.on; D.save(); api.refresh(); };
      api.body.querySelectorAll('#pvR button').forEach(b => b.onclick = () => { hz.r = +b.dataset.r; D.save(); api.refresh(); });
      g('#pvHere').onclick = () => { const f = D.gps.state.last; if (f) { hz.lat = f.lat; hz.lon = f.lon; hz.on = true; D.save(); api.refresh(); D.toast('Home zone set', 'shield'); } else { D.gps.startPhone('privacy'); D.toast('Waiting for location… try again in a moment', 'locate'); setTimeout(() => D.gps.stopPhone('privacy'), 20000); } };
      g('#pvLast').onclick = () => { const p = D.geo.decode(S.trips[0].poly)[0]; hz.lat = p.lat; hz.lon = p.lon; hz.on = true; D.save(); api.refresh(); D.toast('Home zone set', 'shield'); };
      if (g('#pvClr')) g('#pvClr').onclick = () => { hz.lat = hz.lon = null; D.save(); api.refresh(); };
      g('#pvPl').onclick = () => { pv.hidePlate = !pv.hidePlate; D.save(); api.refresh(); };
      g('#pvPr').onclick = () => { pv.privateProfile = !pv.privateProfile; D.save(); api.refresh(); };
    } });
  }
  function devicesPage() { D.ui.push({ title: 'Connected devices', render: api => { api.body.innerHTML = '<div class="' + W + '" style="padding-bottom:30px;padding-top:6px"><div id="dv"></div></div>'; D.perfUI.devView(api.body.querySelector('#dv')); } }); }
  function dataPage() {
    D.ui.push({ title: 'Your data', render: api => {
      const S = D.S, raw = JSON.stringify(S), kb = Math.round(raw.length / 1024);
      api.body.innerHTML = '<div class="' + W + '"><div class="list" style="margin-top:6px">' + row('Vehicles', S.cars.length) + row('Drives', S.trips.length) + row('Performance runs', S.perf.length) + row('Storage used', kb + ' KB') + row('Saved', S.demo ? 'Demo · memory only' : D.store.ok() ? 'On this device' : 'This session only') + '</div>' +
        '<div class="sec"><button class="btn block" id="dFile">' + D.ic('share') + 'Save backup file</button><p class="tiny dim3" style="margin:8px 2px 0">Choose <b>Save to Files</b> and pick iCloud Drive. On a new phone or after reinstalling, restore it below. Includes your cars, photos, drives and runs.' + (S.lastBackup ? ' Last backup ' + new Date(S.lastBackup).toLocaleDateString() + '.' : '') + '</p></div>' +
        '<div class="sec"><button class="btn ghost block" id="dPick">' + D.ic('upload') + 'Restore from backup file</button><input type="file" id="dFileIn" accept=".json,.drive,application/json,text/plain" hidden></div>' +
        '<details class="more" style="margin-top:4px"><summary>Copy &amp; paste instead</summary><div class="sec"><button class="btn line block" id="dEx">' + D.ic('copy') + 'Copy backup to clipboard</button></div>' +
        '<div class="sec"><div class="field"><label>Restore from pasted backup</label><textarea class="inp" id="dIm" rows="4" style="height:auto;padding:12px 14px;font-size:12px;font-family:ui-monospace,monospace" placeholder="Paste a DRIVE backup"></textarea></div><button class="btn ghost block" id="dImGo">Restore</button></div></details>' +
        '<div class="sec"><button class="btn line block" id="dWipe" style="color:var(--red)">' + D.ic('trash') + 'Delete all data on this phone</button></div>' +
        (D.net.on() ? '<div class="sec" style="margin-top:10px"><button class="btn line block" id="dAcct" style="color:var(--red)">' + D.ic('trash') + 'Delete my DRIVE account</button><p class="tiny dim3" style="margin:8px 2px 0">Deletes your account on the DRIVE network: profile, pictures, friends, convoys, VIN registrations and verifications. Data on this phone is kept unless you also delete it above.</p></div>' : '') + '<div style="height:30px"></div></div>';
      const g = x => api.body.querySelector(x);
      g('#dEx').onclick = () => { if (S.demo) { D.toast('Turn off demo mode to back up your own data', 'info'); return; } D.copyText(raw); };
      const restore = text => { let o; try { o = JSON.parse(text); } catch (e) { D.toast('That isn\'t a valid backup', 'warn'); return; } const cells = typeof o._cells === 'string' ? o._cells : null; delete o._cells; const m = D.store2.migrate(o); if (!m || !Array.isArray(m.cars)) { D.toast('That isn\'t a DRIVE backup', 'warn'); return; } D.confirmSheet({ title: 'Replace your data?', body: 'Your current vehicles, drives and runs on this device are replaced by the backup (' + m.cars.length + ' vehicle' + (m.cars.length === 1 ? '' : 's') + ', ' + (m.trips || []).length + ' drives).', ok: 'Restore', danger: true }, () => { m.demo = false; D.store.save(m); if (cells) D.store2.addCells(cells.split(',').filter(Boolean)); D.boot(); }); };
      g('#dImGo').onclick = () => restore(g('#dIm').value);
      g('#dPick').onclick = () => g('#dFileIn').click();
      g('#dFileIn').onchange = e => { const f = e.target.files && e.target.files[0]; if (!f) return; f.text().then(restore, () => D.toast('Couldn\'t read that file', 'warn')); e.target.value = ''; };
      g('#dFile').onclick = async () => {
        if (S.demo) { D.toast('Turn off demo mode to back up your own data', 'info'); return; }
        const o = JSON.parse(raw); o._cells = Array.from(D.store2.cells()).join(',');
        const name = 'DRIVE-backup-' + new Date().toISOString().slice(0, 10) + '.json', blob = new Blob([JSON.stringify(o)], { type: 'application/json' });
        const done = () => { S.lastBackup = Date.now(); D.save(); };
        let file = null; try { file = new File([blob], name, { type: 'application/json' }); } catch (e) { }
        if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
          try { await navigator.share({ files: [file], title: 'DRIVE backup' }); done(); D.toast('Backup saved', 'check'); }
          catch (e) { if (e && e.name !== 'AbortError') D.toast('Couldn\'t open the share sheet', 'warn'); }
          return;
        }
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); done(); D.toast('Backup downloaded', 'check');
      };
      if (g('#dAcct')) g('#dAcct').onclick = () => D.confirmSheet({ title: 'Delete your DRIVE account?', body: 'Your profile, profile pictures, friends, convoys, VIN registrations and verification photos are permanently deleted from the DRIVE network. Road reports you made stay anonymous until they expire. This cannot be undone.', ok: 'Delete account', danger: true }, async () => {
        try { await D.net.deleteAccount(); D.toast('Account deleted', 'check'); api.refresh(); D.refreshTab(); }
        catch (e) { D.err('delete account', e); D.toast('Couldn\'t delete the account: ' + (e.message || 'network error') + '. Try again.', 'warn'); }
      });
      g('#dWipe').onclick = () => D.confirmSheet({ title: 'Delete everything?', body: 'Vehicles, photos, drives, runs, posts and settings on this device are erased. This cannot be undone.', ok: 'Delete all', danger: true }, () => { D.store.wipe(); D.store2.wipeCells(); D.boot(); });
    } });
  }
  function aboutPage() {
    D.ui.push({ title: 'About & limitations', render: api => {
      const cap = D.gps.capability();
      const it = (t, s) => '<div class="li" style="align-items:flex-start"><div class="grow"><div class="t">' + t + '</div><div class="s" style="margin-top:3px">' + s + '</div></div></div>';
      api.body.innerHTML = '<div class="' + W + '"><p class="dim" style="margin:6px 0 18px">DRIVE records real drives with your phone\'s GPS, keeps a showroom-grade record of your cars and times closed-course runs. This is an early web build. Here is exactly what works, and where.</p><div class="list">' +
        it('App version', '<span class="appver">…</span>') +
        it('GPS on this page', cap.ok === true ? 'Available.' : esc(cap.why || 'Not available here.')) +
        it('Live map, reports &amp; friends', 'Works when the DRIVE network server is connected (' + esc(D.net.label()) + '). Other drivers appear only while they record a drive and chose to share: strangers see an approximate spot (~250 m), friends and convoy members see exact position. Reports come from drivers and can be wrong; they expire automatically.') +
        it('VIN verification', 'VIN check uses NHTSA\'s free public decoder (best for US-market cars). VIN registration makes a VIN unique to one account. Owner verification is a human review of photos. None of these checks legal title or registration.') +
        it('Background recording', 'iPhone browsers pause GPS when the screen locks or you switch apps. Keep DRIVE open and mounted. Gaps are detected and shown on each drive. Reliable background tracking needs a native app.') +
        it('Maps', 'OpenFreeMap vector tiles (OpenStreetMap data) where the network allows. Satellite imagery isn\'t included. In demo mode the map shows Calder, a fictional region.') +
        it('Search & routing', 'Photon (OpenStreetMap) for search and the public OSRM demo server for routes, in the hosted version only. Turn-by-turn directions and spoken prompts come from that route. No live traffic, so arrival times are estimates. Lane guidance isn\'t available.') +
        it('Performance timing', 'Phone GPS at about 1 Hz, with interpolation and stated uncertainty. Not equivalent to dedicated 10–25 Hz meters. Closed courses only.') +
        it('Vehicle data', 'The vehicle catalog comes from the US EPA / DOE fuel economy dataset (US-market cars from 1984), NHTSA vPIC for VIN decoding and model lists, and Wikipedia for generations. Each figure shows where it came from. Coverage outside the US market is limited. Live engine data needs a supported OBD-II adapter and the native app; until then it shows as unavailable.') +
        it('Community', 'Posts, convoys and meets you create are stored on this phone. Running a convoy with other drivers needs the DRIVE network (' + esc(D.net.label()) + '). Demo people exist only in demo mode.') +
        it('Photos', 'Your photos always take priority. Reference photos come from Wikimedia Commons under their stated licences, credited on the image; otherwise DRIVE shows an illustration.') +
        '</div><p class="tiny dim3" style="margin:14px 2px 0">Map data © OpenStreetMap contributors · Tiles: OpenFreeMap / OpenMapTiles · MapLibre GL JS (BSD-3-Clause).</p>' +
        (D.PHOTOS && Object.keys(D.PHOTOS).length ? '<div class="sec"><div class="sech"><h2>Photo credits</h2></div><p class="tiny dim3" style="margin:0 2px 10px">Reference photos of each model, from Wikimedia Commons. They show the model, not any owner\'s car. Most have had their background replaced with a studio backdrop (marked “edited”); they keep their original licences.</p><div class="list">' + Object.keys(D.PHOTOS).sort().map(id => { const P = D.PHOTOS[id], v = D.vById(id); return '<a class="li" href="' + esc(P.u) + '" target="_blank" rel="noopener"><div class="grow"><div class="t" style="font-size:14px">' + esc(v ? v.make + ' ' + v.model + (v.trim && v.trim !== 'Base' ? ' ' + v.trim : '') : id) + '</div><div class="s">' + esc(P.a) + ' · ' + esc(P.l) + '</div></div></a>'; }).join('') + '</div></div>' : '') + '<div style="height:30px"></div></div>';
    } });
  }
  function diagPage() {
    D.ui.push({ title: 'Diagnostics', render: api => {
      const cap = D.gps.capability(), q = D.gps.quality();
      api.body.innerHTML = '<div class="' + W + '"><div class="list" style="margin-top:6px">' + row('Geolocation', esc(cap.ok === true ? 'available' : cap.ok === false ? 'blocked' : 'unknown')) + row('GPS status', esc(q.label)) + row('Map renderer', D.drive.V.M ? esc(D.drive.V.M.kind) : '—') + row('Storage', D.store.ok() ? 'localStorage' : 'memory only') + row('Top-level page', window.top === window ? 'yes' : 'no (embedded)') + row('Standalone (Home Screen)', (navigator.standalone || matchMedia('(display-mode: standalone)').matches) ? 'yes' : 'no') + '</div><div class="sec"><div class="sech"><h2>Recent errors</h2></div>' + (D.errors.length ? '<div class="list">' + D.errors.slice(-15).reverse().map(e => '<div class="li"><div class="grow"><div class="t" style="font-size:13px">' + esc(e.where) + '</div><div class="s" style="font-family:ui-monospace,monospace;font-size:11.5px">' + esc(e.msg) + '</div></div></div>').join('') + '</div>' : '<p class="dim small">None.</p>') + '</div>' + (D.cat ? '<div class="list" style="margin-top:14px"><button class="li" data-act="vdsDiag"><div class="grow"><div class="t">Vehicle data diagnostics</div><div class="s">Catalog, generation data, providers, cache, submissions</div></div>' + D.ic('chev', 'chev') + '</button></div>' : '') + '<div style="height:30px"></div></div>';
    } });
  }

  D.on('openTrip', t => tripPage(t.dataset.id));
  D.on('allTrips', t => allTrips(t && t.dataset.car));
  D.on('pSettings', settingsPage); D.on('pPrivacy', privacyPage); D.on('pDevices', devicesPage); D.on('pData', dataPage); D.on('pAbout', aboutPage); D.on('pDiag', diagPage); D.on('vdsDiag', () => D.cat && D.cat.diagPage());
  D.trips = { open: tripPage, share, shareLine, all: allTrips };
  D.profile = { render, about: aboutPage };
})(window.D);
