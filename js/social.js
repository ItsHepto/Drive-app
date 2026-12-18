/* DRIVE — live map: other drivers, road reports (police, crashes, hazards…), alerts ahead, friends.
 * Real data only comes from the DRIVE network (server/schema.sql). Demo mode shows clearly-labelled sample drivers and reports
 * in the fictional demo region. Without the network, your own reports stay on this phone and say so.
 */
(function (D) {
  'use strict';
  const esc = s => D.esc(s);
  const KINDS = {
    police: { n: 'Police', ic: 'police', c: '#3b82ff', subs: ['Visible', 'Hidden', 'Other side'] },
    crash: { n: 'Crash', ic: 'crash', c: '#ff453a', subs: ['Minor', 'Major', 'Other side'] },
    hazard: { n: 'Hazard', ic: 'hazard', c: '#ffb340', subs: ['Object on road', 'Pothole', 'Stopped vehicle', 'Animal', 'Traffic light out', 'Missing sign'] },
    traffic: { n: 'Traffic', ic: 'traffic', c: '#ff6b2c', subs: ['Moderate', 'Heavy', 'Standstill'] },
    closure: { n: 'Road closed', ic: 'closure', c: '#ff2d55', subs: ['Event', 'Crash', 'Construction', 'Hazard'] },
    construction: { n: 'Construction', ic: 'cone', c: '#ff9f0a', subs: ['Lane closed', 'Road work', 'Shoulder work'] },
    weather: { n: 'Weather', ic: 'weather', c: '#5ac8fa', subs: ['Fog', 'Heavy rain', 'Snow', 'Ice', 'Flooding', 'Hail'] },
    camera: { n: 'Camera', ic: 'speedcam', c: '#bf5af2', subs: ['Speed camera', 'Red-light camera'] }
  };
  const TTL = { police: 45, crash: 90, hazard: 120, traffic: 30, closure: 720, construction: 4320, weather: 180, camera: 43200 }; // minutes
  const L = { drivers: [], reports: [], at: 0, center: null, err: null, alerted: {}, asked: {}, timer: 0, demoT: 0, pubAt: 0, pubIn: null, sharing: false };
  const SS = () => D.S.social;
  const mode = () => D.S.demo ? 'demo' : D.net.on() ? 'net' : 'local';

  /* ---------------- data ---------------- */
  async function poll(force) {
    const m = mode(); const S = D.S;
    if (m === 'demo') { demoTick(); return push(); }
    if (m === 'local') { L.drivers = []; L.reports = (S.reportsLocal || []).filter(r => r.exp > Date.now()); return push(); }
    if (!force && Date.now() - L.at < 7000) return;
    const c = center(); if (!c) return;
    L.at = Date.now();
    try {
      const [dr, rp] = await Promise.all([SS().showDrivers ? D.net.rpc('nearby', { plat: c.lat, plon: c.lon, km: 25 }) : [], SS().showReports ? D.net.rpc('reports_near', { plat: c.lat, plon: c.lon, km: 25 }) : []]);
      L.drivers = (dr || []).filter(d => !(SS().blocked || []).includes(d.id)).map(d => Object.assign(d, { t: Date.parse(d.updated_at) }));
      L.reports = (rp || []).map(r => ({ id: r.id, kind: r.kind, sub: r.sub, note: r.note, lat: r.lat, lon: r.lon, hdg: r.hdg, t: Date.parse(r.created_at), exp: Date.parse(r.expires_at), up: r.up, down: r.down, mine: r.mine, vote: r.my_vote, by: r.by_name ? r.by_name + (r.by_handle ? ' · @' + r.by_handle : '') : null }));
      L.err = null;
    } catch (e) { L.err = e.message; D.err('live poll', e); }
    push();
  }
  function center() {
    const f = D.gps.state.last; if (f && Date.now() - (f.t || 0) < 120000) return f;
    const V = D.drive && D.drive.V; return V && V.M ? V.M.center() : f;
  }
  function me() {
    const r = D.rec.state; if (r.on && r.L) return r.L;
    if (D.S.demo) { const W = D.world, T = D.S.lastDemoNode != null ? W.nodes[D.S.lastDemoNode] : W.towns[0]; return D.demo.toLL(T.x, T.y); }
    return D.gps.state.last;
  }

  /* friends' live stats: speed only if they chose to share it (rounded to 5), how long they've been driving, daily streak */
  const spdTxt = d => { if (d.spd == null || !d.precise) return null; const v = D.fmt.spd(d.spd); return v < 3 ? 'Stopped' : Math.round(v / 5) * 5 + ' ' + D.fmt.su(); };
  const durTxt = d => { if (!d.started_at || !d.precise) return null; const m = Math.max(0, Math.round((Date.now() - Date.parse(d.started_at)) / 60000)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0'); };
  const stk = n => n > 1 ? '<span class="fstk">' + D.ic('flame') + n + '</span>' : '';

  // only our own storage bucket or a built-in preset is accepted as someone's banner
  const okBanner = b => !!b && (/^preset:[a-z]+$/.test(b) || (D.net.on() && b.indexOf(D.net.cfg().url + '/storage/v1/object/public/avatars/') === 0));

  /* ---------------- map markers ---------------- */
  function avatarHtml(name, url) { return url ? '<img src="' + esc(url) + '" alt="" loading="lazy">' : '<i>' + esc((name || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()) + '</i>'; }
  function push() {
    const V = D.drive && D.drive.V; if (!V || !V.M || !V.M.setMarkers) return;
    const S = D.S, out = [];
    if (V.layers.drivers !== false && SS().showDrivers) L.drivers.forEach(d => {
      const car = d.car_label ? d.car_label.replace(/^\d{4}\s/, '') : ''; let sp;
      out.push({ id: 'd-' + d.id, lat: d.lat, lon: d.lon, z: d.friend ? 30 : 20, cls: 'mk-dv' + (d.friend ? ' fr' : '') + (d.precise ? '' : ' apx') + (d.demo ? ' demo' : ''),
        html: '<div class="dv">' + (d.precise && d.hdg != null ? '<b class="hd" style="transform:rotate(' + Math.round(d.hdg) + 'deg)"></b>' : '') + '<div class="av">' + avatarHtml(d.name, d.avatar_url) + '</div>' + (d.verify_level >= 2 ? '<span class="vs">' + D.verify.seal({ owner: d.verify_level >= 3 }) + '</span>' : '') + '</div><div class="dvl">' + esc((d.name || d.handle || 'Driver').split(' ')[0]) + ((sp = spdTxt(d)) || car ? '<small>' + (sp ? '<em>' + esc(sp) + '</em>' + (car ? ' · ' : '') : '') + esc(car) + '</small>' : '') + '</div>',
        onTap: () => driverCard(d) });
    });
    if (V.layers.reports !== false && SS().showReports) L.reports.forEach(r => {
      const k = KINDS[r.kind] || KINDS.hazard;
      out.push({ id: 'r-' + r.id, lat: r.lat, lon: r.lon, z: 10, anchor: 'bottom', cls: 'mk-rp' + (r.local ? ' loc' : ''), html: '<div class="rp" style="--k:' + k.c + '">' + D.ic(k.ic) + '</div>', onTap: () => reportCard(r) });
    });
    V.M.setMarkers(out);
    const CM = D.cockpit && D.cockpit.map && D.cockpit.map(); if (CM && CM.setMarkers) CM.setMarkers(out.map(o => Object.assign({}, o, { onTap: o.id[0] === 'r' ? o.onTap : null })));
    const NM = D.nav && D.nav.map && D.nav.map(); if (NM && NM.setMarkers) NM.setMarkers(out.map(o => Object.assign({}, o, { onTap: o.id[0] === 'r' ? o.onTap : null })));
    chip();
  }
  function chip() {
    const el = D.$('#liveChip'); if (!el) return;
    const m = mode(), nd = L.drivers.length, nr = L.reports.length;
    let t, cls = '';
    if (m === 'demo') t = nd + ' drivers · ' + nr + ' reports <span class="badge demo">DEMO</span>';
    else if (m === 'net') { t = L.err ? 'Live map offline' : nd + (nd === 1 ? ' driver' : ' drivers') + ' · ' + nr + (nr === 1 ? ' report' : ' reports'); if (L.sharing) cls = 'shr'; }
    else t = 'Live map · ' + (D.net.status === 'signedout' ? 'join to see drivers' : 'not connected');
    el.className = 'livechip ' + cls; el.innerHTML = (L.sharing ? '<i class="dotlive"></i>' : D.ic('users')) + '<span>' + t + '</span>';
  }

  /* ---------------- sharing my position ---------------- */
  function inHome(f) { const hz = D.S.privacy.homeZone; return hz && hz.on && hz.lat != null && D.geo.dist(f, hz) < (hz.r || 400); }
  async function publish(f) {
    if (!D.rec.state.on || !D.net.on() || D.S.demo) return;
    const s = SS(), want = s.sharePublic || s.shareFriends;
    if (!want) return;
    if (Date.now() - L.pubAt < 5000) return; L.pubAt = Date.now();
    const home = inHome(f);
    if (home) { if (L.sharing) { L.sharing = false; try { await D.net.rpc('live_stop'); } catch (e) { } chip(); } return; }
    try { await D.net.rpc('live_update', { plat: f.lat, plon: f.lon, phdg: f.spd > 1.5 && f.hdg != null ? f.hdg : null, pspd: s.shareSpeed && s.shareFriends && f.spd != null && f.spd >= 0 ? Math.round(f.spd * 10) / 10 : null, pstart: new Date(D.rec.state.t0 || Date.now()).toISOString(), share_public: !!s.sharePublic, share_friends: !!s.shareFriends }); if (!L.sharing) { L.sharing = true; chip(); } }
    catch (e) { D.err('live publish', e); }
  }
  async function stopSharing() { if (!L.sharing) return; L.sharing = false; chip(); try { await D.net.rpc('live_stop'); } catch (e) { } }

  /* ---------------- alerts ahead ---------------- */
  function onFix(f) {
    if (!f) return;
    publish(f);
    if (!D.rec.state.on || !SS().alerts || !L.reports.length) return;
    const hdg = f.spd > 2 ? (f.hdg != null ? f.hdg : D.rec.state.hdg) : null;
    let best = null;
    L.reports.forEach(r => {
      const d = D.geo.dist(f, r); if (d > 1000) return;
      if (d < 140 && L.alerted[r.id] && !L.asked[r.id] && !r.mine && !r.local) { L.asked[r.id] = 1; ask(r); return; }
      if (L.alerted[r.id] || hdg == null) return;
      let a = Math.abs(D.geo.bearing(f, r) - hdg) % 360; if (a > 180) a = 360 - a;
      if (a < 35 && (!best || d < best.d)) best = { r, d };
    });
    if (best) { L.alerted[best.r.id] = 1; banner(best.r, best.d); }
  }
  let bTimer = 0;
  function bannerEl() { let el = D.$('#rAlert'); if (!el) { el = document.createElement('div'); el.id = 'rAlert'; el.className = 'ralert'; document.body.appendChild(el); } return el; }
  function banner(r, d) {
    const k = KINDS[r.kind] || KINDS.hazard, el = bannerEl();
    el.innerHTML = '<div class="ri" style="--k:' + k.c + '">' + D.ic(k.ic) + '</div><div class="grow"><b>' + esc(k.n + (r.sub ? ' · ' + r.sub : '')) + '</b><span>' + esc(D.fmt.dist(d) + ' ' + D.fmt.du() + ' ahead' + (r.demo ? ' · demo' : '')) + '</span></div>';
    el.classList.add('on'); D.haptic('warn'); if (D.S.settings.sound) D.blip && D.blip('alert');
    clearTimeout(bTimer); bTimer = setTimeout(() => el.classList.remove('on'), 7000);
    el.onclick = () => el.classList.remove('on');
  }
  function ask(r) {
    const k = KINDS[r.kind] || KINDS.hazard, el = bannerEl();
    el.innerHTML = '<div class="ri" style="--k:' + k.c + '">' + D.ic(k.ic) + '</div><div class="grow"><b>' + esc(k.n) + ' still there?</b><span>One tap · or ignore</span></div><button class="rv y" data-v="1" aria-label="Still there">' + D.ic('thumbup') + '</button><button class="rv n" data-v="-1" aria-label="Not there">' + D.ic('thumbdown') + '</button>';
    el.classList.add('on'); clearTimeout(bTimer); bTimer = setTimeout(() => el.classList.remove('on'), 9000);
    el.onclick = e => { const b = e.target.closest('[data-v]'); if (b) vote(r, +b.dataset.v); el.classList.remove('on'); };
  }

  /* ---------------- reporting ---------------- */
  function reportSheet() {
    const f = D.gps.state.last, fresh = f && Date.now() - (f.t || 0) < 30000;
    const m = mode();
    const at = m === 'demo' ? me() : fresh ? f : null;
    const V = D.drive && D.drive.V, mc = V && V.M ? V.M.center() : null;
    const moving = f && fresh && f.spd > 4;
    const s = D.sheet({ title: 'Report', html:
      (moving ? '<p class="small dim" style="margin:-4px 0 12px">Passenger? Great. Driving? One tap is enough; details can wait.</p>' : '') +
      '<div class="rgrid">' + Object.keys(KINDS).map(k => '<button class="rtile" data-k="' + k + '" style="--k:' + KINDS[k].c + '"><span>' + D.ic(KINDS[k].ic) + '</span><b>' + KINDS[k].n + '</b></button>').join('') + '</div>' +
      '<div id="rStep"></div>' +
      '<p class="tiny dim3" style="margin:12px 0 0">' + (at ? (m === 'demo' ? 'Demo: placed on the demo map at your demo position.' : 'Placed where you are now (±' + Math.round(f.acc || 10) + ' m).') : mc ? 'No current GPS fix, so it goes at the center of the map. Move the map first if needed.' : 'No position available.') + ' ' + (m === 'net' ? 'Visible to DRIVE drivers nearby' + (SS().anonReports ? ', without your name.' : ' with your name.') : m === 'local' ? 'The DRIVE network isn\'t connected, so this stays on your phone only.' : '') + '</p>' });
    const pos = at || mc; if (!pos) return;
    s.body.querySelectorAll('.rtile').forEach(b => b.onclick = () => {
      s.body.querySelectorAll('.rtile').forEach(x => x.classList.toggle('on', x === b));
      const k = b.dataset.k, K = KINDS[k];
      let sub = null;
      s.body.querySelector('#rStep').innerHTML = '<div class="chips" style="flex-wrap:wrap;margin-top:14px">' + K.subs.map(x => '<button class="chip" data-s="' + esc(x) + '">' + esc(x) + '</button>').join('') + '</div>' + (moving ? '' : '<input class="inp" id="rNote" maxlength="140" placeholder="Add a detail (optional)" style="margin-top:10px">') + (m === 'net' ? '<label class="row" style="gap:10px;margin-top:12px" id="rAnonL">' + D.ui.toggle(SS().anonReports, 'id="rAnon"') + '<span class="small">Post without my name</span></label>' : '') + '<button class="btn block" id="rGo" style="margin-top:14px;background:' + K.c + ';color:#fff">Report ' + esc(K.n.toLowerCase()) + '</button>';
      s.body.querySelectorAll('[data-s]').forEach(c => c.onclick = () => { sub = c.classList.contains('on') ? null : c.dataset.s; s.body.querySelectorAll('[data-s]').forEach(x => x.classList.toggle('on', x.dataset.s === sub)); });
      const an = s.body.querySelector('#rAnon'); if (an) an.onclick = () => { SS().anonReports = !SS().anonReports; an.classList.toggle('on', SS().anonReports); an.setAttribute('aria-checked', SS().anonReports); D.save(); };
      s.body.querySelector('#rGo').onclick = async e => {
        const btn = e.currentTarget; btn.disabled = true;
        const note = (s.body.querySelector('#rNote') || {}).value || null;
        try { await addReport(k, sub, note && note.trim() || null, pos); s.close(); D.haptic('success'); D.toast('Thanks · ' + esc(K.n.toLowerCase()) + ' reported' + (m === 'local' ? ' (on this phone only)' : m === 'demo' ? ' (demo)' : ''), 'report'); }
        catch (er) { btn.disabled = false; D.toast(esc(er.message), 'warn'); }
      };
    });
  }
  async function addReport(kind, sub, note, p) {
    const m = mode(), hdg = D.rec.state.on ? D.rec.state.hdg : null;
    const r = { id: 'r' + D.uid(), kind, sub, note, lat: p.lat, lon: p.lon, hdg, t: Date.now(), exp: Date.now() + TTL[kind] * 60000, up: 0, down: 0, mine: true, by: 'You' };
    if (m === 'net') { await D.net.rpc('report_add', { pkind: kind, psub: sub, pnote: note, plat: p.lat, plon: p.lon, phdg: hdg, panon: !!SS().anonReports }); await poll(true); return; }
    if (m === 'demo') { r.demo = true; L.demoReports.push(r); }
    else { r.local = true; D.S.reportsLocal = (D.S.reportsLocal || []).filter(x => x.exp > Date.now()).concat(r); D.save(); }
    poll(true);
  }
  async function vote(r, v) {
    const m = mode();
    if (m === 'net') { try { await D.net.rpc('report_vote', { rid: r.id, v }); r.vote = v; poll(true); D.toast(v > 0 ? 'Thanks · confirmed' : 'Thanks · we\'ll remove it if others agree', v > 0 ? 'thumbup' : 'thumbdown'); } catch (e) { D.toast(esc(e.message), 'warn'); } return; }
    r.vote = v; if (v > 0) r.up++; else r.down++;
    if (m === 'demo' && r.down >= 2 && r.down > r.up) L.demoReports = L.demoReports.filter(x => x !== r);
    D.toast(v > 0 ? 'Confirmed' + (m === 'demo' ? ' (demo)' : '') : 'Marked not there' + (m === 'demo' ? ' (demo)' : ''), v > 0 ? 'thumbup' : 'thumbdown'); push();
  }
  function reportCard(r) {
    const k = KINDS[r.kind] || KINDS.hazard, my = me(), d = my ? D.geo.dist(my, r) : null, m = mode();
    const ago = Math.max(1, Math.round((Date.now() - r.t) / 60000));
    const s = D.sheet({ title: '', html: '<div class="rcard"><div class="ri lg" style="--k:' + k.c + '">' + D.ic(k.ic) + '</div><div class="grow"><h2>' + esc(k.n) + (r.demo ? ' <span class="badge demo">DEMO</span>' : '') + '</h2><div class="dim small">' + esc([r.sub, ago < 60 ? ago + ' min ago' : Math.round(ago / 60) + ' h ago', d != null ? D.fmt.dist(d) + ' ' + D.fmt.du() + ' away' : null].filter(Boolean).join(' · ')) + '</div></div></div>' +
      (r.note ? '<p style="margin:14px 0 0">' + esc(r.note) + '</p>' : '') +
      '<div class="dim small" style="margin-top:12px">' + esc(r.local ? 'Your report · only on this phone' : r.mine ? 'Your report' : 'Reported by ' + (r.by || 'a DRIVE driver')) + (r.up || r.down ? ' · ' + r.up + ' confirmed · ' + r.down + ' not there' : '') + '</div>' +
      (r.mine || r.local ? '<button class="btn line block" id="rDel" style="margin-top:16px">' + D.ic('trash') + 'Remove my report</button>' : '<div class="g2" style="margin-top:16px"><button class="btn ghost' + (r.vote === -1 ? ' on' : '') + '" data-v="-1">' + D.ic('thumbdown') + 'Not there</button><button class="btn' + (r.vote === 1 ? ' on' : '') + '" data-v="1">' + D.ic('thumbup') + 'Still there</button></div>') +
      (r.kind === 'police' || r.kind === 'camera' ? '<p class="tiny dim3" style="margin:14px 0 0">Reports come from other drivers and can be wrong or out of date. Always follow posted limits.</p>' : '') });
    s.body.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { vote(r, +b.dataset.v); s.close(); });
    const del = s.body.querySelector('#rDel'); if (del) del.onclick = async () => {
      if (m === 'net' && !r.local) { try { await D.net.rpc('report_delete', { rid: r.id }); } catch (e) { D.toast(esc(e.message), 'warn'); return; } }
      else if (r.local) { D.S.reportsLocal = (D.S.reportsLocal || []).filter(x => x.id !== r.id); D.save(); }
      else L.demoReports = L.demoReports.filter(x => x !== r);
      s.close(); poll(true);
    };
  }

  /* ---------------- drivers ---------------- */
  function driverCard(d) {
    const ago = Math.max(0, Math.round((Date.now() - d.t) / 1000)), m = mode();
    const s = D.sheet({ title: '', html: '<div class="dcard">' + (okBanner(d.banner_url) ? D.ui.bannerHTML(d.banner_url) : D.ui.carImg({ vid: d.car_vid, credit: true })) +
      '<div class="who"><div class="av lg">' + avatarHtml(d.name, d.avatar_url) + '</div><div class="grow"><h2>' + esc(d.name || d.handle) + (d.demo ? ' <span class="badge demo">DEMO</span>' : '') + '</h2><div class="dim small">' + esc('@' + d.handle) + '</div></div></div>' +
      '<div class="dcar"><b>' + esc(d.car_label || 'Car not shared') + '</b>' + (d.verify_level >= 2 ? D.verify.badge(d.verify_level, { tap: true }) : '<span class="unv" data-vx="0" role="button">Unverified</span>') + '</div>' +
      '<div class="dim small" style="margin-top:8px">' + (d.precise ? D.ic('pin') + (d.friend ? 'Friend' : 'Convoy') + ' · exact position' : D.ic('pin') + 'Approximate position (within ~250 m)') + ' · updated ' + (ago < 60 ? ago + ' s ago' : Math.round(ago / 60) + ' min ago') + '</div>' +
      (d.precise ? '<div class="dstats"><div><b>' + esc(spdTxt(d) || '—') + '</b><span>' + (spdTxt(d) ? 'Speed now' : 'Speed not shared') + '</span></div><div><b>' + esc(durTxt(d) || '—') + '</b><span>Driving for</span></div><div class="' + (d.streak > 1 ? 'hot' : '') + '"><b>' + (d.streak || 0) + '<small>' + (d.streak === 1 ? 'day' : 'days') + '</small></b><span>Streak</span></div></div>' : d.streak > 1 ? '<div class="dim small" style="margin-top:6px">' + stk(d.streak) + ' day streak</div>' : '') +
      '<div class="g2" style="margin-top:16px">' + (d.friend ? '<button class="btn ghost" disabled>' + D.ic('check') + 'Friends</button>' : '<button class="btn" id="dFr">' + D.ic('plus') + 'Add friend</button>') + '<button class="btn ghost" id="dHide">' + D.ic('eye') + 'Hide</button></div></div>' });
    const fr = s.body.querySelector('#dFr'); if (fr) fr.onclick = async () => {
      if (m === 'demo') { D.toast('Demo driver · friend requests need the DRIVE network', 'info'); return; }
      try { const r = await D.net.rpc('friend_request', { target_handle: d.handle }); D.toast(r === 'accepted' ? 'You\'re now friends' : 'Friend request sent', 'users'); s.close(); poll(true); } catch (e) { D.toast(esc(e.message), 'warn'); }
    };
    s.body.querySelector('#dHide').onclick = () => { SS().blocked = (SS().blocked || []).concat(d.id); D.save(); L.drivers = L.drivers.filter(x => x.id !== d.id); push(); s.close(); D.toast('Hidden on your map. Undo in DRIVE network settings.', 'eye'); };
  }

  /* ---------------- demo world ---------------- */
  L.demoReports = [];
  let demoCars = null;
  function demoInit() {
    const W = D.world, P = D.demo.PEOPLE.concat([{ id: 'leo', name: 'Leo Brandt', car: 'porsche-911-carrera-t', carName: '2024 Porsche 911 Carrera T' }, { id: 'ana', name: 'Ana Ruiz', car: 'ford-mustang-gt-s650', carName: '2024 Ford Mustang GT' }, { id: 'kai', name: 'Kai Mori', car: 'nissan-z-2023', carName: '2023 Nissan Z' }]);
    const V = D.drive && D.drive.V, m = (V && V.M && V.M.center()) || me(), xy = D.demo.toXY(m);
    const near = W.live.filter(e => e.pts.length > 4).map(e => { const q = e.pts[e.pts.length >> 1]; return { e, d: Math.hypot(q[0] - xy.x, q[1] - xy.y) }; }).sort((a, b) => a.d - b.d);
    const spread = [], used = new Set(); near.forEach(n => { if (spread.length < P.length && !used.has(n.e.a) && !used.has(n.e.b)) { spread.push(n); used.add(n.e.a); used.add(n.e.b); } });
    while (spread.length < P.length) spread.push(near[spread.length % near.length]);
    demoCars = P.map((p, i) => ({ p, e: spread[i].e, s: (i * 0.137) % 1, v: 0.004 + (i % 3) * 0.0015, dir: i % 2 ? 1 : -1, lvl: [3, 2, 0, 3, 0, 2, 0][i % 7], friend: i < 2 }));
    const pick = (i, f) => { const e = near[Math.min(near.length - 1, i)].e, j = Math.floor(e.pts.length * f), q = e.pts[j]; return Object.assign(D.demo.toLL(q[0], q[1]), { e }); };
    const now = Date.now();
    L.demoReports = [['police', 'Visible', 2, .5, 9], ['crash', 'Minor', 5, .3, 22], ['hazard', 'Object on road', 1, .7, 4], ['construction', 'Lane closed', 7, .5, 300], ['traffic', 'Heavy', 4, .6, 12], ['camera', 'Speed camera', 9, .4, 2000], ['weather', 'Fog', 11, .5, 40]]
      .map(([kind, sub, ei, f, ago], i) => { const p = pick(ei, f); return { id: 'demo-r' + i, demo: true, kind, sub, lat: p.lat, lon: p.lon, t: now - ago * 60000, exp: now + 3600000, up: (i * 3) % 5, down: i % 2, by: P[i % P.length].name }; });
  }
  function demoTick() {
    if (!demoCars) { const V = D.drive && D.drive.V; if (!V || !V.M) { L.drivers = []; L.reports = []; return; } demoInit(); }
    const now = Date.now();
    L.drivers = demoCars.map((c, i) => {
      c.s += c.v * c.dir; if (c.s > 1 || c.s < 0) { c.dir *= -1; c.s = Math.max(0, Math.min(1, c.s)); }
      const pts = c.e.pts, j = Math.min(pts.length - 2, Math.floor(c.s * (pts.length - 1))), q = pts[j], q2 = pts[j + 1];
      const ll = D.demo.toLL(q[0], q[1]), ll2 = D.demo.toLL(q2[0], q2[1]);
      const hdg = c.dir > 0 ? D.geo.bearing(ll, ll2) : D.geo.bearing(ll2, ll);
      return { id: 'demo-' + c.p.id, demo: true, handle: c.p.id + '.drives', name: c.p.name, car_vid: c.p.car, car_label: c.p.carName, verify_level: c.lvl, lat: ll.lat, lon: ll.lon, hdg, precise: c.friend, friend: c.friend, t: now - (i * 7000) % 40000, spd: c.friend && i === 0 ? 14 + 4 * Math.sin(now / 9000) : null, started_at: c.friend ? new Date(c.t0 || (c.t0 = now - (11 + i * 23) * 60000)).toISOString() : null, streak: [9, 4, 0, 2, 1, 13, 0][i % 7], banner_url: [null, 'preset:sunset', null, 'preset:ocean', null, null, 'preset:green'][i % 7] };
    }).filter(d => !(SS().blocked || []).includes(d.id));
    L.reports = L.demoReports;
  }

  /* ---------------- DRIVE network page (join, sharing, friends) ---------------- */
  function joinSheet(after) {
    let pick = null;
    const s = D.sheet({ title: 'Join the live map', full: true, html: '<p class="dim" style="margin-top:0">See drivers and road reports around you, add friends, and drive together. Creating your DRIVE account needs no email; it lives on this phone.</p>' +
      '<div class="kick" style="margin:18px 0 8px">WHILE YOU\'RE DRIVING, WHO CAN SEE YOU?</div><div class="opts">' +
      [['all', 'Nearby drivers + friends', 'Everyone nearby sees your name, photo and car at an approximate spot (about 250 m). Friends and convoy members see exactly where you are.'], ['friends', 'Friends and convoys only', 'Only people you\'ve added, or who are in your convoy, see you on the map.'], ['none', 'Nobody', 'You can still see others and send reports.']].map(o => '<button class="opt" data-o="' + o[0] + '"><b>' + o[1] + '</b><span>' + o[2] + '</span></button>').join('') + '</div>' +
      '<div class="note" style="margin:16px 0">' + D.ic('shield') + '<span>You only appear while a drive is recording, never inside your home zone, and you disappear the moment you finish. Your speed is never shared unless you turn it on for friends. Change this any time.</span></div><button class="btn block" id="jGo" disabled>Join</button>' });
    s.body.querySelectorAll('.opt').forEach(b => b.onclick = () => { pick = b.dataset.o; s.body.querySelectorAll('.opt').forEach(x => x.classList.toggle('on', x === b)); s.body.querySelector('#jGo').disabled = false; });
    s.body.querySelector('#jGo').onclick = async e => {
      const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Joining…';
      SS().sharePublic = pick === 'all'; SS().shareFriends = pick !== 'none'; D.save();
      try { await D.net.join(); s.close(); D.toast('You\'re on the live map', 'check'); poll(true); after && after(); }
      catch (er) { btn.disabled = false; btn.textContent = 'Join'; D.toast(esc(er.message), 'warn'); }
    };
  }
  function netPage() {
    D.ui.push({ title: 'DRIVE network', render: async api => {
      const S = D.S, s = SS(), st = D.net.status, P = D.net.profile;
      let h = '<div class="wrapx" style="padding-top:6px">';
      h += '<div class="card" style="padding:14px;display:flex;gap:12px;align-items:center"><span class="netdot ' + st + '"></span><div class="grow"><b>' + esc(D.net.label()) + '</b><div class="dim small">' + esc(statusText(st)) + '</div></div>' + (st === 'signedout' ? '<button class="btn sm" id="nJoin">Join</button>' : '') + '</div>';
      if (st === 'on' && P) h += '<div class="list" style="margin-top:12px"><div class="li"><div class="grow dim">Username</div><div class="v" style="color:var(--ink)">@' + esc(P.handle) + '</div></div><div class="li"><div class="grow dim">Badge</div><div class="v">' + (D.verify.badge(P.verify_level, { tap: true }) || '<span class="dim">None yet</span>') + '</div></div></div>';
      h += '<div class="kick" style="margin:22px 0 8px">WHILE DRIVING, SHOW ME TO</div><div class="list">' +
        trow('Nearby drivers', 'Approximate position (~250 m), name, photo and car', 'sharePublic') + trow('Friends and convoys', 'Exact position, heading and how long you\'ve been driving', 'shareFriends') + trow('My speed, to friends', 'Rounded to 5 ' + D.fmt.su() + '. Never shown to strangers, never ranked', 'shareSpeed') + '</div>' +
        '<div class="kick" style="margin:22px 0 8px">ON MY MAP</div><div class="list">' + trow('Other drivers', null, 'showDrivers') + trow('Road reports', 'Police, crashes, hazards, traffic…', 'showReports') + trow('Alerts ahead', 'Banner when a report is on the road ahead', 'alerts') + trow('Report without my name', null, 'anonReports') + '</div>';
      if ((s.blocked || []).length) h += '<button class="lnk" id="nUnb" style="margin-top:10px">Unhide ' + s.blocked.length + ' hidden driver' + (s.blocked.length > 1 ? 's' : '') + '</button>';
      if (st === 'on') {
        h += '<div class="sech" style="margin-top:24px"><h2>Friends</h2><button class="lnk" id="nAdd">Add</button></div><div id="nFr"><p class="dim small">Loading…</p></div>';
        if (P && P.is_admin) h += '<button class="btn ghost block" id="nAdm" style="margin-top:18px">' + D.ic('seal') + 'Review owner verifications</button>';
        h += '<button class="btn line block" id="nLeave" style="margin-top:22px">Leave the DRIVE network on this phone</button>';
      }
      h += '<p class="tiny dim3" style="margin:18px 0 30px">Your account is anonymous and tied to this phone. Leaving or deleting the app\'s data loses it.</p>';
      if (st === 'unconfigured' || D.net.cfg().custom) h += serverForm();
      api.body.innerHTML = h + '</div>';
      const $ = x => api.body.querySelector(x);
      api.body.querySelectorAll('[data-tg]').forEach(t => t.onclick = () => { const k = t.dataset.tg; s[k] = !s[k]; t.classList.toggle('on', s[k]); t.setAttribute('aria-checked', s[k]); D.save(); if ((k === 'sharePublic' || k === 'shareFriends') && !s.sharePublic && !s.shareFriends) stopSharing(); L.pubAt = 0; poll(true); });
      if ($('#nJoin')) $('#nJoin').onclick = () => joinSheet(() => api.refresh());
      if ($('#nUnb')) $('#nUnb').onclick = () => { s.blocked = []; D.save(); demoCars = null; poll(true); api.refresh(); };
      if ($('#nLeave')) $('#nLeave').onclick = () => D.confirmSheet({ title: 'Leave the DRIVE network?', body: 'You\'ll disappear from the map and lose this anonymous account, its friends and badges. Your garage and drives stay on this phone.', ok: 'Leave', danger: true }, async () => { await D.net.leave(); api.refresh(); poll(true); });
      if ($('#nAdm')) $('#nAdm').onclick = () => D.verify.adminPage();
      if ($('#nAdd')) $('#nAdd').onclick = () => addFriendSheet(() => api.refresh());
      if ($('#svGo')) $('#svGo').onclick = () => { D.net.setServer($('#svU').value, $('#svK').value); setTimeout(() => api.refresh(), 600); };
      if ($('#svClr')) $('#svClr').onclick = () => { D.net.setServer(null); setTimeout(() => api.refresh(), 600); };
      if (st === 'on') {
        try {
          const fr = await D.net.rpc('my_friends'); const el = $('#nFr'); if (!el) return;
          el.innerHTML = !fr.length ? '<p class="dim small">No friends yet. Add someone by username, or tap a driver on the map.</p>' : '<div class="list">' + fr.map(f => '<div class="li"><div class="av sm">' + avatarHtml(f.name, f.avatar_url) + '</div><div class="grow"><b>' + esc(f.name || f.handle) + '</b> ' + D.verify.badge(f.verify_level, { icon: true, tap: true }) + stk(f.streak) + '<div class="dim small">@' + esc(f.handle) + (f.car_label ? ' · ' + esc(f.car_label) : '') + '</div></div>' + (f.incoming ? '<button class="btn sm" data-acc="' + f.id + '">Accept</button>' : f.status === 'pending' ? '<span class="dim small">Pending</span>' : '<button class="ibtn sm" data-rm="' + f.id + '" aria-label="Remove friend">' + D.ic('close') + '</button>') + '</div>').join('') + '</div>';
          el.querySelectorAll('[data-acc]').forEach(b => b.onclick = async () => { await D.net.rpc('friend_respond', { other: b.dataset.acc, accept: true }); api.refresh(); });
          el.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => D.confirmSheet({ title: 'Remove friend?', body: 'They\'ll stop seeing your exact position.', ok: 'Remove', danger: true }, async () => { await D.net.rpc('friend_remove', { other: b.dataset.rm }); api.refresh(); }));
        } catch (e) { const el = $('#nFr'); if (el) el.innerHTML = '<p class="dim small">' + esc(e.message) + '</p>'; }
      }
    } });
  }
  const trow = (t, sub, k) => '<div class="li"><div class="grow"><div>' + t + '</div>' + (sub ? '<div class="dim small">' + sub + '</div>' : '') + '</div>' + D.ui.toggle(!!SS()[k], 'data-tg="' + k + '" aria-label="' + esc(t) + '"') + '</div>';
  function statusText(st) {
    return ({ demo: 'Demo mode shows sample drivers and reports in the fictional region. Turn off demo data to use the real network.', unconfigured: 'DRIVE\'s server hasn\'t been connected yet. Until it is, reports you make stay on this phone.', sandbox: 'This preview can\'t reach outside servers. Open DRIVE from its website.', signedout: 'Join to see drivers and reports near you.', connecting: '', on: 'Live map, reports, friends and verification are on.', error: D.net.err || 'Try again in a moment.' })[st] || '';
  }
  function serverForm() {
    const c = D.net.cfg();
    return '<div class="kick" style="margin:8px 0 8px">SERVER (FOR THE APP OWNER)</div><div class="field"><label>Supabase project URL</label><input class="inp" id="svU" value="' + esc(c.custom ? c.url : '') + '" placeholder="https://xxxx.supabase.co" autocapitalize="none" autocorrect="off"></div><div class="field"><label>Anon / publishable key</label><input class="inp" id="svK" value="' + esc(c.custom ? c.key : '') + '" autocapitalize="none" autocorrect="off"></div><div class="g2"><button class="btn sm" id="svGo">Use on this phone</button>' + (c.custom ? '<button class="btn sm line" id="svClr">Reset</button>' : '') + '</div><p class="tiny dim3" style="margin:8px 0 30px">For testing before the values are built into the app. Both are public keys; never paste a secret or service_role key.</p>';
  }
  function addFriendSheet(after) {
    const s = D.sheet({ title: 'Add a friend', html: '<div class="field"><label>Their DRIVE username</label><input class="inp" id="afH" placeholder="username" autocapitalize="none" autocorrect="off"></div><button class="btn block" id="afGo">Send request</button><p class="tiny dim3" style="margin:12px 0 0">Your username: @' + esc(D.net.profile ? D.net.profile.handle : '') + '. Friends see your exact position while you drive (if you share with friends).</p>' });
    s.body.querySelector('#afGo').onclick = async () => { const h = s.body.querySelector('#afH').value.trim().replace(/^@/, ''); if (!h) return; try { const r = await D.net.rpc('friend_request', { target_handle: h }); D.toast(r === 'accepted' ? 'You\'re now friends' : 'Request sent', 'users'); s.close(); after && after(); } catch (e) { D.toast(esc(e.message), 'warn'); } };
  }

  /* ---------------- lifecycle ---------------- */
  function loop() {
    clearInterval(L.timer);
    L.timer = setInterval(() => { if (D.curTab === 'drive' && !document.hidden) poll(); }, D.S.demo ? 1000 : 8000);
  }
  function reset() { demoCars = null; L.drivers = []; L.reports = []; L.alerted = {}; L.asked = {}; L.at = 0; loop(); poll(true); }
  D.gps.subscribe(onFix);
  D.rec.on(() => { if (!D.rec.state.on) { stopSharing(); if (D.net.on() && !D.S.demo) setTimeout(() => D.net.syncProfile().catch(() => { }), 1500); } });
  D.net.subscribe(() => { chip(); if (D.net.on()) poll(true); });
  D.on('report', reportSheet);
  D.on('netPage', netPage);
  D.on('netJoin', () => D.net.configured() && !D.net.sandboxed() && !D.S.demo ? joinSheet() : netPage());
  D.social = { KINDS, poll, push, reset, loop, reportSheet, netPage, joinSheet, chip, state: L, mode, _fix: onFix };
})(window.D);
