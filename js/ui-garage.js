/* DRIVE — Garage: showroom, vehicle profile (factory / current build / measured), build sheet, maintenance, registration */
(function (D) {
  'use strict';
  const esc = s => D.esc(s);
  const W = 'wrapx';

  /* ---------- tab ---------- */
  function render() {
    const S = D.S, el = D.$('#scr-garage');
    let h = '<div class="ph"><div class="grow"><h1>Garage</h1><div class="sub">' + (S.cars.length ? S.cars.length + (S.cars.length === 1 ? ' vehicle' : ' vehicles') : 'Your cars live here') + '</div></div><div class="acts">' + (S.demo ? '<span class="demo-flag">DEMO</span>' : '') + '<button class="ibtn" data-act="addCar" aria-label="Add a vehicle">' + D.ic('plus') + '</button></div></div><div class="' + W + '" style="margin-top:14px">';
    if (!S.cars.length) {
      h += '<div class="empty" style="padding-top:30px">' + D.ic('car') + '<h3>Start with the car you drive</h3><p style="margin:0 0 18px">Pick it from the database or enter it yourself. Your own photos replace reference images everywhere.</p><button class="btn" data-act="addCar">' + D.ic('plus') + 'Add your car</button></div>';
    } else {
      S.cars.forEach(c => {
        const b = D.st.currentBuild(c), odo = D.st.odometer(c), last = D.st.tripsFor(c.id)[0];
        h += '<button class="gcar" data-act="openCar" data-id="' + c.id + '">' + D.ui.carImg({ car: c, credit: true }) +
          '<div class="meta"><div class="row sb"><div class="y">' + esc((c.year || '') + (c.nick ? ' · “' + c.nick + '”' : '')) + '</div>' + (c.id === S.active ? '<span class="badge acc">Current</span>' : '') + '</div><h3>' + esc(D.st.carName(c).replace(/^\d{4}\s/, '')) + (D.verify.level(c) ? D.verify.badge(D.verify.level(c), { icon: true }) : '') + '</h3>' +
          '<div class="s">' + [odo != null ? D.fmt.n(odo) + ' mi' : null, b.name + ' build', (c.mods || []).length ? (c.mods.length + ' mod' + (c.mods.length > 1 ? 's' : '')) : null, last ? 'Last drive ' + D.f2.dayS(last.t0).toLowerCase() : null].filter(Boolean).map(esc).join(' · ') + '</div></div></button>';
      });
      h += '<button class="addcar" data-act="addCar"><span>' + D.ic('plus') + 'Add another vehicle</span></button>';
    }
    el.innerHTML = h + '</div>';
  }

  /* ---------- vehicle profile ---------- */
  function carPage(id) {
    D.ui.push({ title: '', over: true, render: api => {
      const S = D.S, c = S.cars.find(x => x.id === id); if (!c) { api.close(); return; }
      const f = D.st.factory(c), b = D.st.currentBuild(c), odo = D.st.odometer(c), trips = D.st.tripsFor(c.id), tt = D.st.totals(trips);
      const runs = S.perf.filter(r => r.car === c.id);
      const tab = TAB[c.id] || 'over', vl = D.verify.level(c), P = c.photos || [], cfx = c.cfg || {};
      let h = '<div class="hero">' + D.ui.carImg({ car: c, credit: true, eager: true }) + '<div class="cap"><div class="y">' + esc([c.year, f.gen, c.color].filter(Boolean).join(' · ')) + '</div><h1>' + esc(c.nick || ((f.make || '') + ' ' + (f.model || ''))) + (vl ? D.verify.badge(vl, { icon: true }) : '') + '</h1><div class="tr">' + esc(c.nick ? D.st.carName(c) : (f.trim && f.trim !== 'Base' ? f.trim : '')) + '</div></div></div>';
      h += '<div class="' + W + '">';
      // actions: one row
      h += '<div class="row cact">' + (c.id !== S.active ? '<button class="btn sm" id="cAct">' + D.ic('check') + 'Make current</button>' : '<span class="curpill">' + D.ic('check') + 'Current car</span>') + '<span class="grow"></span><button class="btn sm ghost" id="cEdit">' + D.ic('edit') + 'Edit</button><button class="ibtn" id="cShare" aria-label="Share build sheet">' + D.ic('share') + '</button></div>';
      if (!vl || vl < 2) h += '<button class="verrow" id="cVer">' + (vl ? D.verify.badge(vl) : '<span class="vbadge l0">' + D.ic('seal') + '<b>Not verified</b></span>') + '<span class="grow dim small">' + (vl === 1 ? (D.net.on() ? 'Lock it to your account so others see it' : 'VIN matches this car') : c.vin ? (c.vinv && c.vinv.vin === c.vin && c.vinv.match === 'mismatch' ? 'VIN belongs to a different car · fix it' : 'Check your VIN to get the badge') : 'Add your VIN for the badge') + '</span>' + D.ic('chev', 'chev') + '</button>';
      const nMods = (c.mods || []).length, nDue = (c.maint || []).filter(m => !m.done).length;
      h += '<div class="seg ctabs" id="cTabs">' + [['over', 'Overview'], ['build', 'Build' + (nMods ? ' · ' + nMods : '')], ['service', 'Service' + (nDue ? ' · ' + nDue : '')], ['drives', 'Drives' + (trips.length ? ' · ' + trips.length : '')]].map(([k, n]) => '<button data-tab="' + k + '" class="' + (tab === k ? 'on' : '') + '">' + n + '</button>').join('') + '</div>';
      if (tab === 'over') {
        h += '<div class="stats" style="--n:3;margin-top:16px"><div>' + (odo != null ? '<b>' + D.fmt.n(odo) + '<small>mi</small></b>' : '<b><button class="lnk" id="cOdo" style="font-size:17px;color:var(--acc)">Add</button></b>') + '<span>Odometer' + (c.trackedMi ? ' · est.' : '') + '</span></div><div><b>' + D.fmt.dist(tt.dist) + '<small>' + D.fmt.du() + '</small></b><span>With DRIVE</span></div><div><b style="font-family:var(--ui);font-size:20px;font-weight:650;line-height:1.3">' + esc(b.name) + '</b><span>Build</span></div></div>';
        h += '<div class="sec"><div class="sech"><h2>Specs</h2><button class="lnk" id="cSpecs">All specs</button></div>' + specList(c, f, b, runs, cfx) + '<div id="cRank"></div></div>';
        h += '<div class="sec"><div class="sech"><h2>Photos</h2>' + (P.length > 1 ? '<span class="dim small">Tap to set cover</span>' : '') + '</div><div class="gal">' + P.map((p, i) => '<img src="' + esc(p) + '" data-ph="' + i + '" alt="Photo ' + (i + 1) + '" style="' + ((c.hero || 0) === i ? 'outline:2px solid var(--ink);outline-offset:2px' : '') + '">').join('') + '<button class="addp" id="cPh" aria-label="Add photo">' + D.ic('camera') + '</button></div>' +
          (!P.length ? '<p class="tiny dim3" style="margin:8px 0 0">The photo above shows this model, not your car. Add yours to replace it.</p>' : '') + '</div>';
        const own = c.purchase && c.purchase.date ? (Date.now() - new Date(c.purchase.date).getTime()) / (365.25 * 864e5) : null;
        const spent = (c.mods || []).reduce((a, m) => a + (+m.cost || 0), 0) + (c.maint || []).reduce((a, m) => a + (+m.cost || 0), 0);
        const OW = [c.purchase && c.purchase.date ? row('Owned since', D.f2.dateS(c.purchase.date) + (own != null ? ' · ' + (own < 1 ? Math.max(1, Math.round(own * 12)) + ' mo' : own.toFixed(1) + ' yrs') : '')) : '', c.purchase && c.purchase.price ? row('Paid', D.fmt.money(c.purchase.price)) : '', spent ? row('Spent on mods & service', D.fmt.money(spent)) : '', c.plate ? row('Plate', S.privacy.hidePlate ? '<span class="dim">Hidden · private</span>' : esc(c.plate)) : '', c.vin ? row('VIN', esc(D.verify.mask(c.vin))) : ''].filter(Boolean);
        if (OW.length || c.notes) h += '<div class="sec"><div class="sech"><h2>Ownership</h2></div>' + (OW.length ? '<div class="list">' + OW.join('') + '</div>' : '') + (c.notes ? '<p class="small dim" style="margin:12px 2px 0">' + esc(c.notes) + '</p>' : '') + '</div>';
        h += '<p style="text-align:center;margin:26px 0 30px"><button class="lnk" id="cDel" style="color:var(--red)">Remove from garage</button></p>';
      } else if (tab === 'build') {
        h += '<div class="sec" style="margin-top:18px"><button class="btn block" data-act="addMod" data-id="' + c.id + '">' + D.ic('plus') + 'Log a modification</button></div>' + '<div class="sec" style="margin-top:14px">' + timeline(c) + '</div>' +
          '<div class="row" style="justify-content:center;gap:22px;margin:14px 0 30px"><button class="lnk" id="cBuild">Start a new stage</button><button class="lnk" id="cDyno">Add a dyno result</button></div>';
      } else if (tab === 'service') {
        h += '<div class="sec" style="margin-top:18px"><button class="btn block" id="cMt">' + D.ic('plus') + 'Log service or set a reminder</button></div><div class="sec" style="margin-top:14px;margin-bottom:30px">' + maintList(c) + '</div>';
      } else {
        h += '<div class="sec" style="margin-top:18px;margin-bottom:30px">' + (trips.length ? trips.slice(0, 15).map(D.drive.tripRow).join('') + (trips.length > 15 ? '<button class="btn ghost block" data-act="allTrips" data-car="' + c.id + '" style="margin-top:10px">All ' + trips.length + ' drives</button>' : '') : '<div class="empty sm"><b>No drives with this car yet</b><span>Start a drive on the Drive tab while this is your current car.</span></div>') + '</div>';
      }
      h += '</div>';
      api.body.innerHTML = h;
      const $ = s => api.body.querySelector(s);
      if ($('#cAct')) $('#cAct').onclick = () => { S.active = c.id; D.save(); D.toast(esc(D.st.carName(c, true)) + ' is now your current vehicle', 'check'); api.refresh(); D.drive.refresh(); if (D.net.on()) D.net.syncProfile().catch(() => { }); };
      const on = (q, fn) => { const e = $(q); if (e) e.onclick = fn; };
      $('#cEdit').onclick = () => editCar(c, api);
      on('#cVer', () => D.verify.page(c));
      $('#cShare').onclick = () => shareBuild(c);
      api.body.querySelectorAll('#cTabs [data-tab]').forEach(t => t.onclick = () => { TAB[c.id] = t.dataset.tab; api.refresh(); });
      on('#cOdo', () => editCar(c, api));
      if ($('#cPh')) $('#cPh').onclick = () => D.ui.pickImage(1600, url => { c.photos = (c.photos || []).concat(url); if (c.photos.length === 1) c.hero = 0; if (D.save(true) === false) { c.photos.pop(); D.toast('Not enough storage for another photo', 'warn'); } D.ach.check(); api.refresh(); });
      api.body.querySelectorAll('[data-ph]').forEach(im => im.onclick = () => photoSheet(c, +im.dataset.ph, api));
      on('#cSpecs', () => specPage(c));
      if ($('#cExp')) $('#cExp').onclick = () => D.cat.familyPage(c.cfg.famId, c.year);
      if ($('#cRank') && D.cat) D.cat.myRank(c).then(G => { const el = $('#cRank'); if (!G || !G.length || !el || !el.isConnected) return; el.innerHTML = '<div class="tiny dim3" style="margin:12px 2px 6px">Combined ' + (G[0].mpge ? 'MPGe' : 'fuel economy') + ' (EPA): ' + esc(D.fmt.spec(G[0].val, G[0].mpge ? 'MPGe' : 'mpg')) + '</div><div class="list">' + G.map(g => row(esc(g.n), '#' + g.pos + ' <span class="dim">of ' + D.fmt.n(g.count) + '</span>')).join('') + '</div><p class="tiny dim3" style="margin:6px 2px 0">Ranked against EPA-listed configurations. Ties share a place.</p>'; }).catch(() => { });
      on('#cBuild', () => buildSheet(c, api));
      on('#cDyno', () => dynoSheet(c, api));
      on('#cMt', () => maintSheet(c, null, api));
      api.body.querySelectorAll('[data-mt]').forEach(x => x.onclick = () => maintSheet(c, (c.maint || []).find(m => m.id === x.dataset.mt), api));
      api.body.querySelectorAll('[data-mod]').forEach(x => x.onclick = () => modSheet(c, (c.mods || []).find(m => m.id === x.dataset.mod), api));
      on('#cDel', () => D.confirmSheet({ title: 'Remove ' + esc(D.st.carName(c)) + '?', body: 'Its build sheet, maintenance log and photos are deleted from this device. Drives and performance runs stay in your history.', ok: 'Remove', danger: true }, () => { S.cars = S.cars.filter(x => x.id !== c.id); if (S.active === c.id) S.active = S.cars[0] ? S.cars[0].id : null; D.save(); api.close(); D.refreshTab(); D.drive.refresh(); }));
    } });
  }
  const TAB = {};
  const row = (k, v) => '<div class="li"><div class="grow dim">' + k + '</div><div class="v" style="color:var(--ink)">' + v + '</div></div>';

  function best(runs, id) { let b = null; runs.forEach(r => { const x = r.results[id]; if (x && !x.lift && x.val != null && (!b || x.val < b.r.val)) b = { r: x, run: r }; }); return b; }
  function spec3(c, f, b, runs) {
    const bRuns = runs.filter(r => r.build === b.id);
    const m60 = best(bRuns, '0-60'), mq = best(bRuns, 'quarter');
    const est = f.est || [];
    const claim = (val, e) => val == null ? '<span class="dim3">—</span>' : val + (e ? '<div class="src">EST.</div>' : '');
    const isStock = !(c.builds || []).length || b.id === c.builds[0].id;
    const curPow = b.hp ? b.hp + ' hp<div class="src">' + (b.src === 'dyno' ? 'OWNER DYNO' : 'TUNER CLAIM') + '</div>' : '<span class="dim3">' + (isStock ? 'Stock' : 'Not logged') + '</span>';
    const dy = (c.dyno || []).filter(x => x.build === b.id).sort((x, y) => y.whp - x.whp)[0];
    const dash = '<span class="dim3">—</span>';
    let h = '<div class="spec3"><div class="h"></div><div class="h">FACTORY</div><div class="h">THIS BUILD</div><div class="h">MEASURED</div>';
    h += '<div class="l">Power</div><div class="n">' + claim(f.hp != null ? f.hp + ' hp' : null, est.includes('hp')) + '</div><div class="n">' + curPow + '</div><div class="n">' + (dy ? dy.whp + ' whp<div class="src">DYNO · UNVERIFIED</div>' : dash) + '</div>';
    h += '<div class="l">Torque</div><div class="n">' + claim(f.tq != null ? f.tq + ' lb-ft' : null, est.includes('tq')) + '</div><div class="n">' + (b.tq ? b.tq + ' lb-ft' : isStock ? '<span class="dim3">Stock</span>' : dash) + '</div><div class="n">' + (dy && dy.wtq ? dy.wtq + ' lb-ft<div class="src">WHEEL</div>' : dash) + '</div>';
    h += '<div class="l">0–60 mph</div><div class="n">' + claim(f.z60 != null ? f.z60 + ' s' + (f.z62 ? '*' : '') : null) + '</div><div class="n">' + dash + '</div><div class="n">' + mres(m60, '0-60') + '</div>';
    h += '<div class="l">¼ mile</div><div class="n">' + claim(f.qm != null ? f.qm + ' s' : null) + '</div><div class="n">' + dash + '</div><div class="n">' + mres(mq, 'quarter') + '</div>';
    h += '<div class="l">Weight</div><div class="n">' + claim(f.lb != null ? D.fmt.n(f.lb) + ' lb' : null, est.includes('lb')) + '</div><div class="n">' + dash + '</div><div class="n">' + dash + '</div></div>';
    h += '<p class="tiny dim3" style="margin:10px 0 0">Factory: manufacturer figures' + (f.z62 ? ' (*0–62 mph claim)' : '') + (!c.vid ? ', entered by you' : '') + '. This build: what you have logged. Measured: your best DRIVE run on the ' + esc(b.name) + ' build, with its source.</p>';
    return h;
  }
  // the few figures that matter, only the ones we have; your measured best sits next to the factory figure
  function specList(c, f, b, runs, cfx) {
    const bRuns = runs.filter(r => r.build === b.id), est = f.est || [];
    const m60 = best(bRuns, '0-60'), mq = best(bRuns, 'quarter');
    const dy = (c.dyno || []).filter(x => x.build === b.id).sort((x, y) => y.whp - x.whp)[0];
    const mine = (m, id) => m ? ' <span class="mybest">' + D.perf.fmtRes(m.r, D.perf.tById(id)) + ' yours</span>' : '';
    const R = [];
    if (f.hp != null || b.hp || dy) R.push(['Power', [f.hp != null ? f.hp + ' hp' + (est.includes('hp') ? ' (est.)' : '') : null, b.hp ? 'build ' + b.hp + ' hp' : null, dy ? 'dyno ' + dy.whp + ' whp' : null].filter(Boolean).join(' · ')]);
    if (f.tq != null) R.push(['Torque', f.tq + ' lb-ft']);
    if (f.z60 != null || m60) R.push(['0–60 mph', (f.z60 != null ? f.z60 + ' s' + (f.z62 ? ' (0–62)' : '') : '') + mine(m60, '0-60')]);
    if (f.qm != null || mq) R.push(['¼ mile', (f.qm != null ? f.qm + ' s' : '') + mine(mq, 'quarter')]);
    if (f.engine) R.push(['Engine', esc(f.engine)]);
    if (f.drive) R.push(['Drive', esc(f.drive)]);
    if (f.lb != null) R.push(['Weight', D.fmt.n(f.lb) + ' lb' + (est.includes('lb') ? ' (est.)' : '')]);
    if (cfx.gen) R.push(['Generation', esc(D.genName(cfx.gen.label))]);
    if (cfx.trim) R.push(['Trim', esc(cfx.trim)]);
    if (!R.length) return '<p class="dim small" style="margin:0">No figures for this car yet. Tap All specs to add them.</p>';
    return '<div class="list">' + R.map(r => row(r[0], r[1])).join('') + '</div>';
  }
  function mres(m, id) { if (!m) return '<span class="dim3">—</span>'; const T = D.perf.tById(id); return '<button data-act="openRun" data-id="' + m.run.id + '" style="text-align:left;font:inherit;color:inherit">' + D.perf.fmtRes(m.r, T) + '<div class="src">' + esc(D.perf.SRC[m.run.src].n.toUpperCase()) + '</div></button>'; }

  function timeline(c) {
    const items = [];
    (c.builds || []).forEach(b => items.push({ d: b.date || '', k: 'b', h: '<div class="it b"><div class="d">' + (b.date ? D.f2.dateS(b.date) : 'Start') + '</div><div class="t">' + esc(b.name) + ' build</div>' + (b.notes ? '<div class="s">' + esc(b.notes) + '</div>' : '') + '</div>' }));
    (c.mods || []).forEach(m => items.push({ d: m.date || '', h: '<button class="it" data-mod="' + m.id + '" style="display:block;text-align:left;width:100%"><div class="d">' + (m.date ? D.f2.dateS(m.date) : '') + (m.odo ? ' · ' + D.fmt.n(m.odo) + ' mi' : '') + '</div><div class="t">' + esc(m.name) + '</div><div class="s">' + esc([m.cat, m.cost ? D.fmt.money(m.cost) : null].filter(Boolean).join(' · ')) + (m.claim ? '<br><span class="dim3">Claim: ' + esc(m.claim) + '</span>' : '') + '</div></button>' }));
    (c.dyno || []).forEach(x => items.push({ d: x.date || '', h: '<div class="it"><div class="d">' + (x.date ? D.f2.dateS(x.date) : '') + '</div><div class="t">Dyno: ' + x.whp + ' whp' + (x.wtq ? ' / ' + x.wtq + ' lb-ft' : '') + '</div><div class="s">' + esc(x.dyno || 'Dyno sheet') + ' · owner-submitted, unverified</div>' + (x.img ? '<img src="' + esc(x.img) + '" alt="Dyno sheet" style="margin-top:8px;width:120px;border-radius:8px">' : '') + '</div>' }));
    if (items.length <= 1) return '<p class="dim small" style="margin:0 0 12px">Stock and unmodified. Log modifications to build an ownership timeline.</p>';
    items.sort((a, b) => b.d.localeCompare(a.d) || (a.k === 'b' ? 1 : -1));
    return '<div class="tl">' + items.map(i => i.h).join('') + '</div>';
  }
  function maintList(c) {
    const M = c.maint || [], odo = D.st.odometer(c), now = Date.now();
    const due = M.filter(m => !m.done), done = M.filter(m => m.done).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    if (!M.length) return '<p class="dim small" style="margin:0">No service history yet. Log services and set reminders by date or mileage.</p>';
    let h = '<div class="list">';
    due.forEach(m => { const dd = m.due ? Math.ceil((new Date(m.due).getTime() - now) / 864e5) : null, dm = m.dueOdo && odo != null ? m.dueOdo - odo : null; const over = (dd != null && dd < 0) || (dm != null && dm < 0);
      h += '<button class="li" data-mt="' + m.id + '"><div class="lic" style="' + (over ? 'color:var(--red)' : 'color:var(--amber)') + '">' + D.ic('clock') + '</div><div class="grow"><div class="t">' + esc(m.type) + '</div><div class="s">Due ' + [m.due ? D.f2.dateS(m.due) + (dd != null ? ' (' + (dd < 0 ? -dd + ' days overdue' : 'in ' + dd + ' days') + ')' : '') : null, m.dueOdo ? 'at ' + D.fmt.n(m.dueOdo) + ' mi' + (dm != null ? ' (' + (dm < 0 ? D.fmt.n(-dm) + ' mi over' : D.fmt.n(dm) + ' mi left') + ')' : '') : null].filter(Boolean).join(' · ') + '</div></div>' + D.ic('chev', 'chev') + '</button>'; });
    done.slice(0, 4).forEach(m => { h += '<button class="li" data-mt="' + m.id + '"><div class="lic">' + D.ic('check') + '</div><div class="grow"><div class="t">' + esc(m.type) + '</div><div class="s">' + [m.date ? D.f2.dateS(m.date) : null, m.odo ? D.fmt.n(m.odo) + ' mi' : null, m.shop].filter(Boolean).map(esc).join(' · ') + '</div></div><div class="v">' + (m.cost ? D.fmt.money(m.cost) : '') + '</div></button>'; });
    return h + '</div>' + (done.length > 4 ? '<p class="tiny dim3" style="margin:8px 2px 0">+' + (done.length - 4) + ' older records</p>' : '');
  }

  const CLS_L = { reported: 'Published', claim: 'Maker claim', tested: 'Independent test', estimate: 'Estimate', calc: 'Calculated', user: 'Your figure' };
  function specConflicts(c, L) {
    // Owner figures that disagree with a sourced figure by >5 % are kept side by side and logged for review — never merged.
    const u = c.spec || {}, out = [];
    ['hp', 'tq', 'lb'].forEach(k => { const sv = L.find(x => x.key === k && x.src !== 'user' && typeof x.value === 'number'); if (sv && typeof u[k] === 'number' && Math.abs(u[k] - sv.value) / sv.value > 0.05) out.push({ key: k, label: sv.label, src: sv.src, value: sv.value, user: u[k], unit: sv.unit }); });
    if (out.length) { D.S.vdsConflicts = D.S.vdsConflicts || []; out.forEach(x => { const id = c.id + ':' + x.key; const prev = D.S.vdsConflicts.find(y => y.id === id); if (!prev || prev.user !== x.user) { D.S.vdsConflicts = D.S.vdsConflicts.filter(y => y.id !== id).concat([{ id, car: c.id, famId: c.cfg && c.cfg.famId, year: c.year, key: x.key, src: x.src, value: x.value, user: x.user, at: Date.now() }]); D.save(); } }); }
    return out;
  }
  function specPage(c) {
    D.ui.push({ title: 'Specifications', render: api => {
      if (!D.vds) return;
      const L = D.vds.specs(c), CF = specConflicts(c, L), groups = [];
      L.forEach(x => { let g = groups.find(g => g.n === x.group); if (!g) groups.push(g = { n: x.group, rows: [] }); g.rows.push(x); });
      const used = [...new Set(L.map(x => x.src))];
      const cf = c.cfg || {}, gen = cf.gen;
      let h = '<div class="' + W + '"><div class="row" style="gap:14px;margin:6px 0 14px">' + D.ui.carImg({ car: c, cls: 'thumb' }) + '<div><div style="font-weight:650">' + esc(D.st.carName(c)) + '</div><div class="small dim">' + (gen ? esc(D.genName(gen.label)) + '' : cf.src === 'user' ? 'Entered by owner' : 'Catalog vehicle') + '</div></div></div>';
      if (!L.length) h += '<div class="empty sm"><p class="dim">No sourced specifications for this car yet. DRIVE doesn\'t fill gaps with guesses.</p></div>';
      if (CF.length) h += '<div class="note warn" style="margin-bottom:12px">' + D.ic('info') + '<span>' + CF.map(x => esc(x.label) + ': your figure ' + esc(D.fmt.spec(x.user, x.unit)) + ' vs ' + esc(D.fmt.spec(x.value, x.unit)) + ' (' + esc(D.vds.SRC[x.src].name) + ')').join('<br>') + '. Both are kept; neither is changed.</span></div>';
      groups.forEach(g => {
        h += '<div class="sec"><div class="sech"><h2>' + esc(g.n) + '</h2></div><div class="list">';
        g.rows.forEach(x => {
          const S = D.vds.SRC[x.src] || { name: x.src };
          const tag = '<span class="src-l src-' + esc(x.src) + '">' + esc(S.name.replace(/ \(.*\)$/, '').replace(' fuel economy data', '')) + (x.cls && x.cls !== 'reported' && x.cls !== 'user' ? ' · ' + esc(CLS_L[x.cls] || x.cls) : '') + '</span>';
          const val = typeof x.value === 'number' ? D.fmt.spec(x.value, x.unit) : String(x.value);
          h += '<div class="li" style="align-items:flex-start"><div class="grow"><div class="dim" style="font-size:14px">' + esc(x.label) + '</div>' + (x.note ? '<div class="tiny dim3" style="margin-top:2px">' + esc(x.note) + '</div>' : '') + '</div><div style="text-align:right;max-width:62%"><div style="color:var(--ink);white-space:normal">' + esc(val) + '</div><div style="margin-top:3px">' + (x.url ? '<a href="' + esc(x.url) + '" target="_blank" rel="noopener">' + tag + '</a>' : tag) + '</div></div></div>';
        });
        h += '</div></div>';
      });
      h += '<div class="sec"><div class="sech"><h2>Sources</h2></div><div class="list">' + used.map(k => { const S = D.vds.SRC[k] || { name: k }; return '<div class="li"><div class="grow">' + esc(S.name) + '</div>' + (S.url ? '<a class="small" href="' + esc(S.url) + '" target="_blank" rel="noopener">' + esc(S.url.replace(/^https:\/\/|\/$/g, '')) + '</a>' : '') + '</div>'; }).join('') + '</div>' +
        '<p class="tiny dim3" style="margin:8px 2px 0">Maker claims are the manufacturer\'s published figures; independent tests are measured by a named publication. Generation facts describe the whole generation, not your exact car. Values vary by market, year and options.</p></div>';
      h += '<div class="g2" style="margin:16px 0 30px"><button class="btn ghost" id="spFix">' + D.ic('edit') + 'Add my figure</button>' + (D.cat ? '<button class="btn ghost" id="spRep">' + D.ic('flag') + 'Report an error</button>' : '') + '</div>';
      if (D.cat && cf.famId) h = h.replace('<div class="sec"><div class="sech"><h2>Sources', '<button class="btn ghost block" id="spExp" style="margin-top:16px">Explore the ' + esc(cf.famName || 'model') + ' in the encyclopedia</button><div class="sec"><div class="sech"><h2>Sources');
      api.body.innerHTML = h + '</div>';
      api.body.querySelector('#spFix').onclick = () => fixSpec(c, api);
      const rp = api.body.querySelector('#spRep'); if (rp) rp.onclick = () => D.cat.correction({ kind: 'spec', famId: cf.famId || null, year: c.year, label: D.st.carName(c), cfgKey: cf.c ? cf.c.k : null });
      const ex = api.body.querySelector('#spExp'); if (ex) ex.onclick = () => D.cat.familyPage(cf.famId, c.year);
    } });
  }
  function fixSpec(c, api) {
    const keys = [['hp', 'Power (hp)'], ['tq', 'Torque (lb-ft)'], ['lb', 'Curb weight (lb)'], ['engine', 'Engine'], ['trans', 'Transmission'], ['drive', 'Drivetrain'], ['trim', 'Trim'], ['gen', 'Generation']];
    const s = D.sheet({ title: 'Correct a spec', html: '<p class="dim small" style="margin-top:0">Your correction applies to your car only and is labelled as yours.</p><div class="field"><label>Field</label><select class="inp" id="fk">' + keys.map(k => '<option value="' + k[0] + '">' + k[1] + '</option>').join('') + '</select></div><div class="field"><label>Value</label><input class="inp" id="fv"></div><div class="field"><label>Source (optional)</label><input class="inp" id="fs" placeholder="e.g. window sticker, owner\'s manual"></div><button class="btn block" id="fGo">Save correction</button>' });
    s.body.querySelector('#fGo').onclick = () => { const k = s.body.querySelector('#fk').value, raw = s.body.querySelector('#fv').value.trim(); if (!raw) return; c.spec = c.spec || {}; c.spec[k] = ['hp', 'tq', 'lb'].includes(k) ? (parseFloat(raw) || null) : raw; c.specSrc = Object.assign(c.specSrc || {}, { [k]: s.body.querySelector('#fs').value.trim() }); D.save(); s.close(); api.refresh(); };
  }
  function photoSheet(c, i, api) {
    const s = D.sheet({ title: 'Photo', html: '<img src="' + esc(c.photos[i]) + '" alt="" style="width:100%;border-radius:14px;margin-bottom:14px"><div class="g2"><button class="btn" id="pH">Set as cover</button><button class="btn ghost" id="pR">' + D.ic('trash') + 'Remove</button></div>' });
    s.body.querySelector('#pH').onclick = () => { c.hero = i; D.save(); s.close(); api.refresh(); D.refreshTab(); };
    s.body.querySelector('#pR').onclick = () => { c.photos.splice(i, 1); if ((c.hero || 0) >= c.photos.length) c.hero = 0; D.save(); s.close(); api.refresh(); };
  }
  function shareBuild(c) {
    const f = D.st.factory(c), b = D.st.currentBuild(c), runs = D.S.perf.filter(r => r.car === c.id && r.build === b.id), m60 = best(runs, '0-60');
    D.ui.shareCard({ kick: 'BUILD SHEET · ' + b.name.toUpperCase(), title: D.st.carName(c), sub: [(c.mods || []).length + ' logged modifications', c.color].filter(Boolean).join(' · '), car: c, badge: D.S.demo ? 'DEMO DATA' : null, badgeCol: '#ffb340',
      stats: [[f.hp ? f.hp : '—', 'factory hp'], [m60 ? D.perf.fmtRes(m60.r, D.perf.tById('0-60')) : '—', m60 ? '0–60 · ' + D.perf.SRC[m60.run.src].n : '0–60 not measured'], [D.st.odometer(c) != null ? D.fmt.n(D.st.odometer(c)) : '—', 'miles']],
      foot: (c.mods || []).slice(0, 4).map(m => m.name).join(' · ') || 'Stock' });
  }

  /* ---------- edit / mods / builds / maintenance / dyno ---------- */
  const COLORS = [['Black', '#0d0d0f'], ['White', '#eceef0'], ['Silver', '#b9bdc3'], ['Gray', '#5b6069'], ['Blue', '#22345a'], ['Red', '#9b1b22'], ['Green', '#2f4d3a'], ['Yellow', '#d9b23a'], ['Orange', '#d06a26'], ['Brown', '#5a4334']];
  function editCar(c, api) {
    const s = D.sheet({ title: 'Edit vehicle', full: true, html: detailsForm(c) + '<button class="btn block" id="eGo" style="margin:6px 0 10px">Save</button>' });
    bindDetails(s.body, c);
    s.body.querySelector('#eGo').onclick = () => { readDetails(s.body, c); D.save(); s.close(); api && api.refresh(); D.refreshTab(); D.verify.autoCheck(c); if (D.net.on() && c.id === D.S.active) D.net.syncProfile().catch(() => { }); };
  }
  function detailsForm(c, fresh) {
    const v = D.st.carSpec(c), yrs = v ? v.yrs : null;
    return (fresh && yrs && yrs[0] !== yrs[1] ? '<div class="field"><label>Model year</label><select class="inp" id="dYr">' + Array.from({ length: yrs[1] - yrs[0] + 1 }, (_, i) => yrs[1] - i).map(y => '<option' + (y === c.year ? ' selected' : '') + '>' + y + '</option>').join('') + '</select></div>' : '') +
      '<div class="field"><label>Nickname (optional)</label><input class="inp" id="dNick" value="' + esc(c.nick || '') + '" maxlength="30"></div>' +
      '<div class="field"><label>Color</label><div class="swatches" id="dSw">' + COLORS.map(([n, hx]) => '<button class="sw' + ((c.colorHex || '') === hx ? ' on' : '') + '" style="background:' + hx + '" data-c="' + n + '" data-h="' + hx + '" aria-label="' + n + '"></button>').join('') + '</div><input class="inp" id="dCol" value="' + esc(c.color || '') + '" placeholder="Paint name, e.g. Navarra Blue" style="margin-top:8px"></div>' +
      '<div class="field"><label>Odometer (miles)</label><input class="inp" id="dOdo" inputmode="numeric" value="' + (c.odo != null ? Math.round(D.st.odometer(c)) : '') + '"></div>' +
      '<div class="field"><label>Modification status</label><div class="seg" id="dMod">' + [['stock', 'Stock'], ['light', 'Light mods'], ['modified', 'Modified']].map(([k, n]) => '<button class="' + ((c.modStatus || 'stock') === k ? 'on' : '') + '" data-k="' + k + '">' + n + '</button>').join('') + '</div></div>' +
      '<div class="g2"><div class="field"><label>Purchase date</label><input class="inp" type="date" id="dPd" value="' + esc(c.purchase && c.purchase.date || '') + '"></div><div class="field"><label>Price paid</label><input class="inp" id="dPp" inputmode="numeric" value="' + esc(c.purchase && c.purchase.price || '') + '"></div></div>' +
      '<div class="field"><label>Fuel</label><input class="inp" id="dFuel" value="' + esc(c.fuel || (v && v.fuel) || '') + '"></div>' +
      '<div class="field"><label>License plate · always private</label><input class="inp" id="dPl" value="' + esc(c.plate || '') + '" autocapitalize="characters"></div>' +
      '<div class="field"><label>VIN (optional)</label><input class="inp" id="dVin" value="' + esc(c.vin || '') + '" autocapitalize="characters" maxlength="17" style="font-family:var(--num);letter-spacing:.06em"><div class="tiny dim" id="dVinR"></div></div>' +
      '<div class="field"><label>Notes</label><textarea class="inp" id="dNotes" rows="3" style="height:auto;padding:12px 14px">' + esc(c.notes || '') + '</textarea></div>';
  }
  function bindDetails(el, c) {
    el.querySelectorAll('#dSw .sw').forEach(b => b.onclick = () => { el.querySelectorAll('#dSw .sw').forEach(x => x.classList.remove('on')); b.classList.add('on'); c._hex = b.dataset.h; const ci = el.querySelector('#dCol'); if (!ci.value || COLORS.some(x => x[0] === ci.value)) ci.value = b.dataset.c; });
    el.querySelectorAll('#dMod button').forEach(b => b.onclick = () => { el.querySelectorAll('#dMod button').forEach(x => x.classList.remove('on')); b.classList.add('on'); });
    const vi = el.querySelector('#dVin'), vr = el.querySelector('#dVinR');
    const chk = () => { vr.innerHTML = vinCheck(vi.value); }; vi.oninput = chk; chk();
  }
  function readDetails(el, c) {
    const g = s => el.querySelector(s);
    if (g('#dYr')) c.year = +g('#dYr').value;
    c.nick = g('#dNick').value.trim(); c.color = g('#dCol').value.trim(); if (c._hex) { c.colorHex = c._hex; delete c._hex; }
    const o = parseInt(g('#dOdo').value.replace(/[^\d]/g, ''), 10); if (isFinite(o) && (c.odo == null || o !== Math.round(D.st.odometer(c)))) { c.odo = o; c.trackedMi = 0; c.odoDate = Date.now(); }
    const mk = g('#dMod .on'); c.modStatus = mk ? mk.dataset.k : 'stock';
    c.purchase = { date: g('#dPd').value || null, price: parseFloat(g('#dPp').value.replace(/[^\d.]/g, '')) || null };
    c.fuel = g('#dFuel').value.trim(); c.plate = g('#dPl').value.trim().toUpperCase(); const nv = g('#dVin').value.trim().toUpperCase(); if (nv !== (c.vin || '')) { if (c.vinv && c.vinv.claimed && c.vinv.hash && D.net.on()) D.net.rpc('vin_release', { vhash: c.vinv.hash }).catch(() => { }); delete c.vinv; } c.vin = nv; c.notes = g('#dNotes').value.trim();
  }
  /* Offline VIN check: format, North American check digit, maker code and model-year code. It cannot identify trim. */
  const WMI = { WAU: 'Audi', WUA: 'Audi Sport', WBA: 'BMW', WBS: 'BMW M', WDD: 'Mercedes-Benz', W1K: 'Mercedes-Benz', WP0: 'Porsche', WP1: 'Porsche SUV', WVW: 'Volkswagen', WVG: 'Volkswagen SUV', '3VW': 'Volkswagen (Mexico)', JTD: 'Toyota', JTE: 'Toyota', JTN: 'Toyota', '4T1': 'Toyota (US)', '5TF': 'Toyota truck (US)', '2T3': 'Toyota (Canada)', JHM: 'Honda', '19X': 'Honda (US)', '2HG': 'Honda (Canada)', '1HG': 'Honda (US)', JM1: 'Mazda', JF1: 'Subaru', JF2: 'Subaru', JN1: 'Nissan', '1N4': 'Nissan (US)', KMH: 'Hyundai', KNA: 'Kia', KND: 'Kia', '1FA': 'Ford', '1FT': 'Ford truck', '1G1': 'Chevrolet', '1GC': 'Chevrolet truck', '1G6': 'Cadillac', '2C3': 'Chrysler/Dodge (Canada)', '1C4': 'Jeep/Chrysler', '5YJ': 'Tesla', '7SA': 'Tesla', '7FC': 'Rivian', YV1: 'Volvo', YV4: 'Volvo SUV', ZFF: 'Ferrari', ZHW: 'Lamborghini', SBM: 'McLaren', JTH: 'Lexus', JTJ: 'Lexus', '19U': 'Acura (US)', '58A': 'Lexus (US)' };
  const TR = { A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9, S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9 };
  function vinCheck(v) {
    v = (v || '').toUpperCase().trim(); if (!v) return '';
    if (v.length < 17) return v.length + '/17 characters';
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(v)) return '<span style="color:var(--red)">Not a valid VIN format (VINs never use I, O or Q).</span>';
    const w = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2]; let sum = 0; for (let i = 0; i < 17; i++) sum += (/\d/.test(v[i]) ? +v[i] : TR[v[i]]) * w[i];
    const cd = sum % 11 === 10 ? 'X' : String(sum % 11), na = /^[1-5]/.test(v);
    const yc = 'ABCDEFGHJKLMNPRSTVWXY123456789', yi = yc.indexOf(v[9]); const yrs = yi < 0 ? [] : [1980 + yi, 2010 + yi].filter(y => y <= new Date().getFullYear() + 1);
    const man = WMI[v.slice(0, 3)];
    return [man ? 'Maker code: ' + man : 'Maker code ' + v.slice(0, 3) + ' (not in offline list)', yrs.length ? 'Model year code: ' + yrs.join(' or ') : null, na ? (cd === v[8] ? '<span style="color:var(--green)">Check digit valid</span>' : '<span style="color:var(--amber)">Check digit does not match</span>') : 'Check digit not used outside North America'].filter(Boolean).join(' · ') + '. Offline check only; full decoding needs a VIN service.';
  }

  function modSheet(c, m, api) {
    const isNew = !m; m = m || { id: D.uid(), date: new Date().toISOString().slice(0, 10), cat: 'Engine', name: '', cost: null, odo: D.st.odometer(c), build: D.st.currentBuild(c).id };
    if (!(c.builds || []).length) c.builds = [{ id: 'b-' + D.uid(), name: 'Stock', date: c.purchase && c.purchase.date }];
    const CATS = ['Engine', 'Intake', 'Exhaust', 'Turbo / supercharger', 'Fuel', 'Cooling', 'Transmission', 'Suspension', 'Brakes', 'Wheels & tyres', 'Aero', 'Exterior', 'Interior', 'Lighting', 'Electronics', 'Other'];
    const s = D.sheet({ title: isNew ? 'Add modification' : 'Modification', full: true, html: '<div class="field"><label>What did you change?</label><input class="inp" id="mN" value="' + esc(m.name) + '" placeholder="e.g. Cat-back exhaust"></div><div class="field"><label>Category</label><select class="inp" id="mC">' + CATS.map(x => '<option' + (x === m.cat ? ' selected' : '') + '>' + x + '</option>').join('') + '</select></div><div class="g2"><div class="field"><label>Date</label><input class="inp" type="date" id="mD" value="' + esc(m.date || '') + '"></div><div class="field"><label>Odometer</label><input class="inp" id="mO" inputmode="numeric" value="' + (m.odo != null ? Math.round(m.odo) : '') + '"></div></div><div class="g2"><div class="field"><label>Cost</label><input class="inp" id="mCost" inputmode="decimal" value="' + (m.cost || '') + '"></div><div class="field"><label>Build stage</label><select class="inp" id="mB">' + c.builds.map(b => '<option value="' + b.id + '"' + (b.id === m.build ? ' selected' : '') + '>' + esc(b.name) + '</option>').join('') + '</select></div></div><div class="field"><label>Manufacturer or tuner claim (optional)</label><input class="inp" id="mCl" value="' + esc(m.claim || '') + '" placeholder="Saved as a claim, never as measured"></div><button class="btn block" id="mGo">' + (isNew ? 'Add to build sheet' : 'Save') + '</button>' + (!isNew ? '<button class="btn line block" id="mDel" style="margin-top:10px;color:var(--red)">Delete</button>' : '') });
    const g = x => s.body.querySelector(x);
    g('#mGo').onclick = () => { const n = g('#mN').value.trim(); if (!n) { g('#mN').focus(); return; } Object.assign(m, { name: n, cat: g('#mC').value, date: g('#mD').value, odo: parseInt(g('#mO').value, 10) || null, cost: parseFloat(g('#mCost').value) || null, build: g('#mB').value || D.st.currentBuild(c).id, claim: g('#mCl').value.trim() || null }); if (isNew) { c.mods = (c.mods || []).concat(m); if (!c.modStatus || c.modStatus === 'stock') c.modStatus = 'light'; } D.save(); D.ach.check(); s.close(); if (api) api.refresh(); D.refreshTab(); if (isNew) D.toast('Added to build sheet', 'wrench'); };
    if (g('#mDel')) g('#mDel').onclick = () => { c.mods = c.mods.filter(x => x.id !== m.id); D.save(); s.close(); api && api.refresh(); };
  }
  function buildSheet(c, api) {
    const s = D.sheet({ title: 'New build stage', html: '<p class="dim small" style="margin-top:0">Start a new stage when performance changes (a tune, new turbo, weight reduction). Runs are filed under the stage they were recorded on, so before/after comparisons stay honest.</p><div class="field"><label>Name</label><input class="inp" id="bN" placeholder="e.g. Stage 2"></div><div class="field"><label>Date</label><input class="inp" type="date" id="bD" value="' + new Date().toISOString().slice(0, 10) + '"></div><div class="g2"><div class="field"><label>Power (hp, optional)</label><input class="inp" id="bH" inputmode="numeric"></div><div class="field"><label>Source</label><select class="inp" id="bS"><option value="claim">Tuner claim</option><option value="dyno">My dyno result</option></select></div></div><div class="field"><label>Notes</label><input class="inp" id="bNo"></div><button class="btn block" id="bGo">Create stage</button>' });
    const g = x => s.body.querySelector(x);
    g('#bGo').onclick = () => { const n = g('#bN').value.trim(); if (!n) { g('#bN').focus(); return; } if (!(c.builds || []).length) c.builds = [{ id: 'b-' + D.uid(), name: 'Stock', date: c.purchase && c.purchase.date }]; c.builds.push({ id: 'b-' + D.uid(), name: n, date: g('#bD').value, hp: parseInt(g('#bH').value, 10) || null, src: g('#bS').value, notes: g('#bNo').value.trim() }); D.save(); s.close(); api.refresh(); };
  }
  function dynoSheet(c, api) {
    let img = null;
    const s = D.sheet({ title: 'Add dyno result', html: '<div class="note" style="margin-bottom:14px">' + D.ic('info') + '<span>Dyno results are owner-submitted and shown as unverified. Wheel figures vary between dyno types, so DRIVE never converts them to crank horsepower.</span></div><div class="g2"><div class="field"><label>Peak wheel hp</label><input class="inp" id="yH" inputmode="numeric"></div><div class="field"><label>Peak wheel lb-ft</label><input class="inp" id="yT" inputmode="numeric"></div></div><div class="field"><label>Dyno type / shop</label><input class="inp" id="yS" placeholder="e.g. Dynojet 224x"></div><div class="field"><label>Date</label><input class="inp" type="date" id="yD" value="' + new Date().toISOString().slice(0, 10) + '"></div><button class="btn ghost block" id="yP">' + D.ic('camera') + 'Attach dyno sheet photo</button><div id="yPv"></div><button class="btn block" id="yGo" style="margin-top:12px">Save</button>' });
    const g = x => s.body.querySelector(x);
    g('#yP').onclick = () => D.ui.pickImage(1200, u => { img = u; g('#yPv').innerHTML = '<img src="' + u + '" style="width:100%;border-radius:10px;margin-top:10px" alt="Dyno sheet">'; });
    g('#yGo').onclick = () => { const hp = parseInt(g('#yH').value, 10); if (!hp) { g('#yH').focus(); return; } c.dyno = (c.dyno || []).concat({ id: D.uid(), whp: hp, wtq: parseInt(g('#yT').value, 10) || null, dyno: g('#yS').value.trim(), date: g('#yD').value, img, build: D.st.currentBuild(c).id, verified: false }); D.save(); s.close(); api.refresh(); };
  }
  const MT = ['Oil & filter', 'Tyre rotation', 'New tyres', 'Brake pads', 'Brake fluid', 'Coolant', 'Spark plugs', 'Air filter', 'Cabin filter', 'Transmission fluid', 'Differential fluid', 'Battery', 'Alignment', 'Inspection', 'Other'];
  function maintSheet(c, m, api) {
    const isNew = !m; m = m || { id: D.uid(), type: 'Oil & filter', done: true, date: new Date().toISOString().slice(0, 10), odo: D.st.odometer(c) };
    const s = D.sheet({ title: isNew ? 'Maintenance' : esc(m.type), full: true, html: '<div class="seg" id="kS" style="margin-bottom:16px"><button data-k="1" class="' + (m.done ? 'on' : '') + '">Done</button><button data-k="0" class="' + (!m.done ? 'on' : '') + '">Reminder</button></div><div class="field"><label>Service</label><select class="inp" id="tT">' + MT.map(x => '<option' + (x === m.type ? ' selected' : '') + '>' + x + '</option>').join('') + '</select></div><div id="kBody"></div><button class="btn block" id="tGo">Save</button>' + (!isNew && !m.done ? '<button class="btn ghost block" id="tDone" style="margin-top:10px">' + D.ic('check') + 'Mark as done today</button>' : '') + (!isNew ? '<button class="btn line block" id="tDel" style="margin-top:10px;color:var(--red)">Delete</button>' : '') });
    const g = x => s.body.querySelector(x); let done = !!m.done;
    const body = () => { g('#kBody').innerHTML = done ? '<div class="g2"><div class="field"><label>Date</label><input class="inp" type="date" id="tD" value="' + esc(m.date || '') + '"></div><div class="field"><label>Odometer</label><input class="inp" id="tO" inputmode="numeric" value="' + (m.odo != null ? Math.round(m.odo) : '') + '"></div></div><div class="g2"><div class="field"><label>Cost</label><input class="inp" id="tC" inputmode="decimal" value="' + (m.cost || '') + '"></div><div class="field"><label>Shop</label><input class="inp" id="tS" value="' + esc(m.shop || '') + '"></div></div>' : '<div class="g2"><div class="field"><label>Due date</label><input class="inp" type="date" id="tDu" value="' + esc(m.due || '') + '"></div><div class="field"><label>Due at (mi)</label><input class="inp" id="tDo" inputmode="numeric" value="' + (m.dueOdo || '') + '"></div></div>'; };
    body();
    s.body.querySelectorAll('#kS button').forEach(b => b.onclick = () => { done = b.dataset.k === '1'; s.body.querySelectorAll('#kS button').forEach(x => x.classList.toggle('on', x === b)); body(); });
    const fin = () => { if (isNew) c.maint = (c.maint || []).concat(m); D.save(); D.ach.check(); s.close(); api.refresh(); D.drive.refresh(); };
    g('#tGo').onclick = () => { m.type = g('#tT').value; m.done = done; if (done) { m.date = g('#tD').value; m.odo = parseInt(g('#tO').value, 10) || null; m.cost = parseFloat(g('#tC').value) || null; m.shop = g('#tS').value.trim(); } else { m.due = g('#tDu').value || null; m.dueOdo = parseInt(g('#tDo').value, 10) || null; } fin(); };
    if (g('#tDone')) g('#tDone').onclick = () => { m.done = true; m.date = new Date().toISOString().slice(0, 10); m.odo = D.st.odometer(c); fin(); };
    if (g('#tDel')) g('#tDel').onclick = () => { c.maint = c.maint.filter(x => x.id !== m.id); D.save(); s.close(); api.refresh(); D.drive.refresh(); };
  }

  /* ---------- registration ---------- */
  function addCar() { return D.add.open(); }
  function addCarLegacy() {
    const st = { make: null, q: '', manual: false };
    const pg = D.ui.push({ title: 'Add a vehicle', render: api => {
      let h = '<div class="' + W + '">';
      if (st.manual) h += manualForm();
      else if (!st.make) h += '<h2 style="font:700 28px/1.1 var(--ui);letter-spacing:-.02em;margin:6px 0 6px">What do you drive?</h2><p class="dim" style="margin:0 0 16px">Any car works. Add it by VIN and it\'s VIN Verified straight away, or pick it from the list.</p><button class="vinadd" id="aVin">' + D.verify.seal() + '<span class="grow"><b>Add by VIN</b><small>Any make, any model · instant VIN Verified badge</small></span>' + D.ic('chev', 'chev') + '</button><div class="kick" style="margin:22px 0 10px">Or choose from ' + D.VEH.length + ' models</div><div class="search" style="margin-bottom:16px"><span>' + D.ic('search') + '</span><input class="inp" id="aQ" placeholder="Search make or model" value="' + esc(st.q) + '" autocomplete="off"></div><div id="aRes"></div>';
      else {
        const L = D.VEH.filter(v => v.make === st.make).sort((a, b) => a.model.localeCompare(b.model) || b.year - a.year);
        h += '<div class="kick" style="margin:6px 0 4px">' + esc(st.make.toUpperCase()) + '</div><h2 style="font:700 28px/1.1 var(--ui);letter-spacing:-.02em;margin:0 0 16px">Which model?</h2>' + L.map(vpick).join('') + '<button class="btn line block" id="aMan" style="margin:10px 0 30px">My ' + esc(st.make) + ' isn\'t listed</button>';
      }
      api.body.innerHTML = h + '</div>';
      const $ = s => api.body.querySelector(s);
      if (st.manual) { bindManual(api); return; }
      if (!st.make) {
        const draw = () => { const q = st.q.toLowerCase().trim(), out = $('#aRes');
          if (!q) out.innerHTML = '<div class="makes">' + D.MAKES.map(m => '<button data-mk="' + esc(m) + '">' + esc(m) + '</button>').join('') + '<button data-man="1" style="background:transparent;box-shadow:inset 0 0 0 1px var(--line2)">Other make</button></div><div style="height:30px"></div>';
          else { const L = D.VEH.filter(v => (v.make + ' ' + v.model + ' ' + v.trim + ' ' + (v.gen || '')).toLowerCase().includes(q)).slice(0, 30); out.innerHTML = (L.length ? L.map(vpick).join('') : '<p class="dim">No match in the database.</p>') + '<button class="btn line block" data-man="1" style="margin:10px 0 30px">Enter it manually</button>'; }
          out.querySelectorAll('[data-mk]').forEach(b => b.onclick = () => { st.make = b.dataset.mk; api.refresh(); api.el.scrollTop = 0; });
          out.querySelectorAll('[data-man]').forEach(b => b.onclick = () => { st.manual = true; api.refresh(); });
          out.querySelectorAll('[data-vid]').forEach(b => b.onclick = () => details(b.dataset.vid));
        };
        $('#aQ').oninput = e => { st.q = e.target.value; draw(); }; draw();
        $('#aVin').onclick = () => vinAdd();
      } else {
        api.body.querySelectorAll('[data-vid]').forEach(b => b.onclick = () => details(b.dataset.vid));
        $('#aMan').onclick = () => { st.manual = true; api.refresh(); };
      }
    } });
    pg.el.querySelector('[data-back]').onclick = () => { if (st.manual) { st.manual = false; pg.refresh(); } else if (st.make) { st.make = null; pg.refresh(); } else D.ui.pop(pg); };
    function vpick(v) { return '<button class="vpick" data-vid="' + v.id + '">' + D.ui.carImg({ vid: v.id, cls: 'thumb', label: false }) + '<div class="grow"><div style="font-weight:650">' + esc(v.make + ' ' + v.model) + '</div><div class="small dim">' + esc([v.trim !== 'Base' ? v.trim : null, v.gen, v.yrs[0] === v.yrs[1] ? v.yrs[0] : v.yrs[0] + '–' + v.yrs[1]].filter(Boolean).join(' · ')) + '</div><div class="tiny dim3">' + esc([v.engine, v.hp ? v.hp + ' hp' : null, v.drive].filter(Boolean).join(' · ')) + '</div></div></button>'; }
    function manualForm() {
      const F = [['mk', 'Make', st.make || ''], ['md', 'Model', ''], ['yr', 'Year', ''], ['tr', 'Trim (optional)', ''], ['gen', 'Generation (optional)', ''], ['en', 'Engine (optional)', ''], ['hp', 'Power, hp (optional, as published)', ''], ['tq', 'Torque, lb-ft (optional)', '']];
      return '<h2 style="font:700 28px/1.1 var(--ui);letter-spacing:-.02em;margin:6px 0 6px">Enter your vehicle</h2><p class="dim" style="margin:0 0 18px">Specs you enter are labelled as yours. Leave anything you\'re unsure of blank rather than guessing.</p>' + F.map(([k, l, v]) => '<div class="field"><label>' + l + '</label><input class="inp" id="n_' + k + '" value="' + esc(v) + '"' + (['yr', 'hp', 'tq'].includes(k) ? ' inputmode="numeric"' : '') + '></div>').join('') +
        '<div class="g2"><div class="field"><label>Transmission</label><select class="inp" id="n_trans"><option value="">—</option><option>Manual</option><option>Automatic</option><option>Dual-clutch</option><option>CVT</option><option>Single-speed (EV)</option></select></div><div class="field"><label>Drivetrain</label><select class="inp" id="n_drive"><option value="">—</option><option>FWD</option><option>RWD</option><option>AWD</option><option>4WD</option></select></div></div>' +
        '<div class="g2"><div class="field"><label>Body</label><select class="inp" id="n_body">' + ['sedan', 'hatch', 'coupe', 'wagon', 'suv', 'truck', 'roadster', 'fastback'].map(b => '<option>' + b + '</option>').join('') + '</select></div><div class="field"><label>Fuel</label><select class="inp" id="n_fuel"><option>Gasoline</option><option>Diesel</option><option>Hybrid</option><option>Plug-in hybrid</option><option>Electric</option></select></div></div><button class="btn block" id="nGo" style="margin:8px 0 30px">Continue</button>';
    }
    function bindManual(api) {
      api.body.querySelector('#nGo').onclick = () => {
        const g = k => api.body.querySelector('#n_' + k).value.trim();
        const yr = parseInt(g('yr'), 10);
        if (!g('mk') || !g('md') || !(yr > 1885 && yr <= new Date().getFullYear() + 1)) { D.toast('Make, model and a valid year are required', 'warn'); return; }
        details(null, { year: yr, spec: { make: g('mk'), model: g('md'), trim: g('tr'), gen: g('gen'), engine: g('en'), hp: parseInt(g('hp'), 10) || null, tq: parseInt(g('tq'), 10) || null, trans: g('trans'), drive: g('drive'), body: g('body'), fuel: g('fuel'), year: yr } });
      };
    }
  }
  /* Add any car from its VIN: NHTSA decodes it, then the car starts out VIN Verified. */
  function vinAdd() {
    const s = D.sheet({ title: 'Add by VIN', html: '<div style="display:flex;justify-content:center;margin:2px 0 12px"><div class="vbig">' + D.verify.seal({ full: true }) + '</div></div><p class="dim small" style="margin:0 0 14px;text-align:center">The 17-character VIN is on the driver-side door jamb, at the base of the windshield, and on your registration or insurance card. It\'s checked with the free US government decoder (NHTSA) and never shown to other people.</p><div class="field"><label>VIN</label><input class="inp" id="vaV" maxlength="17" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="17 characters" style="font-family:var(--mono);letter-spacing:.08em;text-transform:uppercase"></div><div id="vaR"></div><button class="btn block" id="vaGo" style="margin-top:6px">' + D.ic('search') + 'Look up my car</button>' });
    const $ = q => s.body.querySelector(q), inp = $('#vaV');
    inp.oninput = () => { const p = inp.selectionStart; inp.value = inp.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); try { inp.setSelectionRange(p, p); } catch (e) { } };
    $('#vaGo').onclick = async () => {
      const vin = inp.value.trim().toUpperCase(), out = $('#vaR'), btn = $('#vaGo');
      if (!D.verify.validFormat(vin)) { out.innerHTML = '<p class="small" style="color:var(--amber);margin:0 0 10px">That isn\'t a valid VIN. Check for 17 characters; VINs never use the letters I, O or Q.</p>'; return; }
      btn.disabled = true; btn.innerHTML = 'Looking up…';
      let d;
      try { d = await D.verify.decode(vin); } catch (e) { btn.disabled = false; btn.innerHTML = D.ic('search') + 'Try again'; out.innerHTML = '<p class="small" style="color:var(--amber);margin:0 0 10px">' + esc(e.message || 'Couldn\'t reach the NHTSA decoder. Check your connection and try again.') + '</p>'; return; }
      btn.disabled = false; btn.innerHTML = D.ic('search') + 'Look up my car';
      if (!d.ok || !d.make || !d.year) { out.innerHTML = '<p class="small" style="color:var(--amber);margin:0 0 10px">NHTSA couldn\'t decode this VIN' + (d.note ? ': ' + esc(d.note) : '') + '. Check it for typos. Cars built for outside the US may not decode; you can still add yours from the list and enter the VIN later.</p>'; return; }
      s.close();
      const o = D.verify.carFromVin(d);
      D.verify.pickModel(o, (vid, man) => details(vid, man || { year: d.year, spec: null }, { vin, dec: d }));
    };
    setTimeout(() => inp.focus(), 300);
  }
  function details(vid, man, vinInfo) {
    const v = vid ? D.vById(vid) : null;
    if (vid && vinInfo) man = null;
    const c = { id: 'car-' + D.uid(), vid: vid || null, year: vinInfo ? vinInfo.dec.year : man ? man.year : v.yrs[1], nick: '', color: '', colorHex: null, photos: [], odo: null, trackedMi: 0, purchase: {}, plate: '', vin: '', fuel: v ? v.fuel : man.spec.fuel, modStatus: 'stock', builds: [{ id: 'b-' + D.uid(), name: 'Stock', date: null, notes: 'Factory configuration.' }], mods: [], maint: [], dyno: [], spec: man ? man.spec : null, added: Date.now() };
    if (vinInfo) { c.vin = vinInfo.vin; const m = D.verify.compare(c, vinInfo.dec); c.vinv = { vin: c.vin, dec: vinInfo.dec, cmp: m, match: m.result, t: Date.now() }; }
    D.ui.push({ title: 'Details', render: api => {
      api.body.innerHTML = '<div class="gcar" id="dHero" style="margin:0 0 6px;pointer-events:none">' + D.ui.carImg({ car: c, credit: true }) + '</div><div class="' + W + '"><h2 style="font:700 24px/1.15 var(--ui);letter-spacing:-.02em;margin:4px 0 ' + (vinInfo ? '8px' : '16px') + '">' + esc(D.st.carName(c)) + (D.verify.level(c) ? D.verify.badge(D.verify.level(c), { icon: true }) : '') + '</h2>' + (vinInfo ? '<p style="margin:0 0 16px">' + (D.verify.level(c) ? D.verify.badge(D.verify.level(c)) + ' <span class="small dim">VIN ' + esc(D.verify.mask(c.vin)) + '</span>' : '<span class="small" style="color:var(--amber)">The VIN didn\'t match this model exactly. You can still add it and fix it from the car page.</span>') + '</p>' : '') + '<button class="btn ghost block" id="dPh" style="margin-bottom:18px">' + D.ic('camera') + 'Add a photo of your car</button>' + detailsForm(c, true) + '<button class="btn block" id="dGo" style="margin:6px 0 30px">Add to garage</button></div>';
      bindDetails(api.body, c);
      api.body.querySelector('#dPh').onclick = () => D.ui.pickImage(1600, u => { c.photos = [u]; c.hero = 0; api.body.querySelector('#dHero').innerHTML = D.ui.carImg({ car: c }); api.body.querySelector('#dPh').innerHTML = D.ic('check') + 'Photo added'; });
      api.body.querySelector('#dGo').onclick = () => {
        readDetails(api.body, c);
        if (c.modStatus !== 'stock' && c.builds.length === 1) c.builds.push({ id: 'b-' + D.uid(), name: 'Current', date: new Date().toISOString().slice(0, 10), notes: 'Modified before joining DRIVE. Log mods to complete the build sheet.' });
        c.builds[0].date = c.purchase.date || null;
        D.S.cars.push(c); if (!D.S.active || D.S.cars.length === 1) D.S.active = c.id;
        if (D.save(true) === false) { D.S.cars.pop(); D.toast('Storage is full. Try without a photo.', 'warn'); return; }
        D.ach.check(); D.ui.popAll(); if (D.onCarAdded) D.onCarAdded(c); D.go('garage'); D.drive.refresh(); D.toast(esc(D.st.carName(c, true)) + ' added to your garage' + (D.verify.level(c) ? ' · VIN Verified' : ''), D.verify.level(c) ? 'vcheck' : 'check'); if (!vinInfo) setTimeout(() => D.verify.autoCheck(c), 1200); if (D.net.on()) D.net.syncProfile().catch(() => { });
      };
    } });
  }

  D.on('openCar', t => carPage(t.dataset.id));
  D.on('addCar', () => addCar());
  D.on('addVin', () => D.add.vinFlow());
  D.on('addMod', t => { const c = D.st.car(t && t.dataset.id); if (!c) { addCar(); return; } modSheet(c, null, D.ui.stack.length ? D.ui.stack[D.ui.stack.length - 1] : null); });
  D.garage = { render, carPage, addCar, best, editCar, specPage, _form: { detailsForm, bindDetails, readDetails } };
})(window.D);
