/* DRIVE — Automotive encyclopedia: manufacturers, model families, generation timelines and comparisons,
 * catalog-wide rankings, corrections, missing-car review queue and (developer) database diagnostics.
 * Every number shown here names its source; calculations by DRIVE are labelled as such. */
(function (D) {
  'use strict';
  const esc = s => D.esc(s), W = 'wrapx', NOW_Y = new Date().getFullYear();
  const yrsTxt = g => g && g.years ? g.years[0] + '–' + (g.years[1] && g.years[1] <= NOW_Y ? g.years[1] : 'present') : '';
  const img = o => D.add.catImg(o);
  const skel = n => Array.from({ length: n || 4 }, () => '<div class="skrow"><i></i><div><b></b><s></s></div></div>').join('');

  /* ---------- Explore (Performance tab) ---------- */
  function exploreView(el) {
    let h = '<div class="search big" style="margin-bottom:14px"><span>' + D.ic('search') + '</span><input class="inp" id="exQ" placeholder="Any car: 2006 IS 350, E92 M3, C7 Corvette, B58…" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"></div><div id="exR"></div><div id="exHome">' + skel(3) + '</div>';
    el.innerHTML = h;
    const q = el.querySelector('#exQ'), out = el.querySelector('#exR'), home = el.querySelector('#exHome');
    let tm = 0, seq = 0;
    q.oninput = () => { clearTimeout(tm); tm = setTimeout(async () => {
      const v = q.value.trim(), my = ++seq; home.hidden = !!v; if (!v) { out.innerHTML = ''; return; }
      const R = await D.vds.search(v, { limit: 16 }); if (my !== seq) return;
      out.innerHTML = R.length ? R.map((r, i) => '<button class="vpick" data-ri="' + i + '">' + img({ famId: r.fam.id, year: r.year, gen: r.gen, cls: 'thumb' }) + '<div class="grow"><div style="font-weight:650">' + esc((r.year ? r.year + ' ' : '') + r.fam.make + ' ' + r.fam.name + (r.gen ? ' ' + r.gen.label : '')) + '</div><div class="small dim">' + (r.gen ? yrsTxt(r.gen) : r.fam.y0 + '–' + r.fam.y1) + (r.type === 'engine' ? ' · engine match' : '') + '</div></div>' + D.ic('chev', 'chev') + '</button>').join('') : '<div class="empty sm"><b>No match</b><span>Try a model name or a generation code.</span></div>';
      out.querySelectorAll('[data-ri]').forEach(b => b.onclick = () => { const r = R[+b.dataset.ri]; if (r.gen) genPage(r.fam.id, r.gen.slug); else familyPage(r.fam.id, r.year); });
    }, 140); };
    (async () => {
      const I = await D.vds.index(), S = await genSeedFams();
      if (!home.isConnected) return;
      let x = '';
      if (I.error) x += '<div class="note warn">' + D.ic('warn') + '<span>' + esc(I.error) + '</span></div>';
      const mine = D.S.cars.filter(c => c.cfg && c.cfg.famId);
      if (mine.length) x += '<div class="sech" style="margin-top:4px"><h2>Your cars</h2></div><div class="hscroll bleed">' + mine.map(c => '<button class="tile" data-fam="' + esc(c.cfg.famId) + '" data-y="' + c.year + '">' + D.ui.carImg({ car: c, cls: 'thumb', label: false }) + '<b>' + esc(D.st.carName(c, true)) + '</b><span>' + c.year + (c.cfg.gen ? ' · ' + esc(c.cfg.gen.label) : '') + '</span></button>').join('') + '</div>';
      const feat = S.filter(F => F.gens.filter(g => g.photo).length >= 3).slice(0, 14);
      if (feat.length) x += '<div class="sech" style="margin-top:18px"><h2>Generation timelines</h2></div><div class="hscroll bleed">' + feat.map(F => { const g = F.gens.filter(x => x.photo).slice(-1)[0]; return '<button class="tile wide" data-tl="' + esc(F.famId) + '">' + D.add.photoHTML(g.photo, 'thumb', g.label) + '<b>' + esc(F.title.replace(/ \(.*\)$/, '')) + '</b><span>' + F.gens.length + ' generations · ' + esc(F.gens.map(x => x.label).slice(0, 4).join(' · ')) + (F.gens.length > 4 ? '…' : '') + '</span></button>'; }).join('') + '</div>';
      x += '<div class="sech" style="margin-top:18px"><h2>Manufacturers</h2><span class="dim small">' + I.makes.length + '</span></div><div class="mkgrid">' + I.makes.slice().sort((a, b) => b.n - a.n).slice(0, 24).map(m => '<button data-mk="' + m.id + '"><b>' + esc(m.name) + '</b><span>' + m.nFam + ' models · since ' + m.y0 + '</span></button>').join('') + '</div><button class="btn ghost block sm" id="exAll" style="margin-top:10px">All ' + I.makes.length + ' manufacturers</button>';
      x += '<p class="tiny dim3" style="margin:16px 0 30px">' + srcNote(I) + '</p>';
      home.innerHTML = x;
      home.querySelectorAll('[data-fam]').forEach(b => b.onclick = () => familyPage(b.dataset.fam, +b.dataset.y));
      home.querySelectorAll('[data-tl]').forEach(b => b.onclick = () => familyPage(b.dataset.tl));
      home.querySelectorAll('[data-mk]').forEach(b => b.onclick = () => makeEnc(b.dataset.mk));
      home.querySelector('#exAll').onclick = () => allMakes();
    })();
  }
  async function genSeedFams() {
    const I = await D.vds.index();
    const out = [];
    const seed = await fetchSeed();
    Object.values(seed.fams || {}).forEach(F => { const fid = (F.families || []).map(n => D.vds.slug(F.make) + '/' + D.vds.slug(n)).find(id => I.famById[id]); if (fid) out.push(Object.assign({ famId: fid }, F)); });
    return out;
  }
  let seedP = null;
  function fetchSeed() { if (!seedP) seedP = fetch('data/catalog/gen.json').then(r => r.ok ? r.json() : { fams: {} }).catch(() => ({ fams: {} })); return seedP; }
  function allMakes() {
    let q = '';
    D.ui.push({ title: 'Manufacturers', render: async api => {
      const I = await D.vds.index();
      const draw = () => { const qq = D.vds.norm(q); return '<div class="list">' + I.makes.filter(m => !qq || D.vds.norm(m.name).includes(qq)).map(m => '<button class="li mk" data-mk="' + m.id + '"><div class="grow"><b>' + esc(m.name) + '</b><div class="tiny dim">' + m.nFam + ' model families · ' + m.y0 + '–' + m.y1 + '</div></div>' + D.ic('chev', 'chev') + '</button>').join('') + '</div>'; };
      api.body.innerHTML = '<div class="' + W + '"><div class="search" style="margin:6px 0 10px"><span>' + D.ic('search') + '</span><input class="inp" id="amQ" placeholder="Find a manufacturer" autocomplete="off"></div><div id="amL">' + draw() + '</div><div style="height:30px"></div></div>';
      const bind = () => api.body.querySelectorAll('[data-mk]').forEach(b => b.onclick = () => makeEnc(b.dataset.mk));
      bind(); api.body.querySelector('#amQ').oninput = e => { q = e.target.value; api.body.querySelector('#amL').innerHTML = draw(); bind(); };
    } });
  }

  /* ---------- manufacturer page ---------- */
  async function makeEnc(makeId) {
    const I = await D.vds.index(), m = I.makeById[makeId]; if (!m) return;
    let filt = 'all';
    D.ui.push({ title: '', over: true, render: async api => {
      const seed = await fetchSeed();
      const heroF = m.fams.slice().sort((a, b) => b.n - a.n)[0];
      const groups = { all: 'All', car: 'Cars', suv: 'SUVs', truck: 'Trucks & vans', ev: 'Electric' };
      const kind = f => /pickup|van/i.test(f.cls) ? 'truck' : /sport utility|suv/i.test(f.cls) ? 'suv' : 'car';
      const draw = async () => {
        let L = m.fams.slice();
        if (filt === 'ev') { const rk = await rankData().catch(() => null); const evF = rk ? new Set(rk.rows.filter(r => r[13]).map(r => rk.famIds[r[0]])) : new Set(); L = L.filter(f => evF.has(f.id)); }
        else if (filt !== 'all') L = L.filter(f => kind(f) === filt);
        const cur = L.filter(f => f.y1 >= NOW_Y - 1).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), past = L.filter(f => f.y1 < NOW_Y - 1).sort((a, b) => b.y1 - a.y1);
        const row = f => '<button class="vpick" data-f="' + esc(f.id) + '">' + img({ famId: f.id, cls: 'thumb' }) + '<div class="grow"><div style="font-weight:650">' + esc(f.name) + '</div><div class="small dim">' + f.y0 + '–' + (f.y1 >= NOW_Y ? 'present' : f.y1) + ' · ' + f.years.length + ' model years' + (f.cls ? ' · ' + esc(f.cls) : '') + '</div></div>' + D.ic('chev', 'chev') + '</button>';
        const ref = (D.VEH || []).filter(v => D.vds.compact(v.make).replace('mercedesamg', 'mercedesbenz') === D.vds.compact(m.name).replace('mercedesamg', 'mercedesbenz') && v.hp).sort((a, b) => b.hp - a.hp).slice(0, 5);
        let h = '<div class="hero short">' + img({ famId: heroF.id, cls: '' }) + '<div class="cap"><div class="y">' + m.y0 + '–' + m.y1 + ' · ' + m.nFam + (m.nFam === 1 ? ' model family' : ' model families') + (m.n ? ' · ' + D.fmt.n(m.n) + ' EPA configurations' : '') + '</div><h1>' + esc(m.name) + '</h1></div></div><div class="' + W + '">';
        h += '<div class="chips bleed" style="margin:14px 0 6px">' + Object.entries(groups).map(([k, n]) => '<button class="chip' + (filt === k ? ' on' : '') + '" data-g="' + k + '">' + n + '</button>').join('') + '</div>';
        if (ref.length && filt === 'all') h += '<div class="sec"><div class="sech"><h2>Most powerful</h2><span class="dim small">Reference sheet</span></div>' + ref.map((v, i) => '<button class="rk" data-act="openVeh" data-id="' + v.id + '"><span class="p">' + (i + 1) + '</span>' + D.ui.carImg({ vid: v.id, cls: 'thumb', label: false }) + '<div class="grow"><div style="font-weight:650;font-size:14.5px">' + esc(v.model + (v.trim !== 'Base' ? ' ' + v.trim : '')) + '</div><div class="small dim">' + (v.yrs[0] === v.yrs[1] ? v.yrs[0] : v.yrs[0] + '–' + v.yrs[1]) + '</div></div><b class="v">' + D.fmt.power(v.hp) + '</b></button>').join('') + '</div>';
        if (cur.length) h += '<div class="sec"><div class="sech"><h2>Current and recent</h2><span class="dim small">' + cur.length + '</span></div>' + cur.map(row).join('') + '</div>';
        if (past.length) h += '<div class="sec"><div class="sech"><h2>Model history</h2><span class="dim small">' + past.length + '</span></div>' + past.map(row).join('') + '</div>';
        if (!L.length) h += '<div class="empty sm"><b>Nothing in this group</b></div>';
        const owned = D.S.cars.filter(c => c.cfg && c.cfg.makeId === m.id).length;
        if (owned) h += '<p class="small dim" style="margin:14px 0 0">' + owned + ' in your garage.</p>';
        h += '<p class="tiny dim3" style="margin:18px 0 30px">' + srcNote(I) + '</p></div>';
        api.body.innerHTML = h;
        api.body.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { filt = b.dataset.g; draw(); });
        api.body.querySelectorAll('[data-f]').forEach(b => b.onclick = () => familyPage(b.dataset.f));
      };
      draw();
    } });
  }

  /* ---------- model family page ---------- */
  async function familyPage(famId, year) {
    const I = await D.vds.index(), f = I.famById[famId]; if (!f) return;
    D.ui.push({ title: '', over: true, render: api => {
      api.body.innerHTML = '<div class="hero short">' + img({ famId, year, cls: '' }) + '<div class="cap"><div class="y">' + esc(f.make) + '</div><h1>' + esc(f.name) + '</h1></div></div><div class="' + W + '">' + skel(3) + '</div>';
      (async () => {
        const G = await D.vds.gens(famId).catch(() => ({ gens: [] }));
        if (!api.body.isConnected) return;
        const gl = (G && G.gens || []).filter(g => g.years);
        const latest = gl.slice().reverse().find(g => g.photo || g.image);
        let h = '<div class="hero short">' + img({ famId, gen: latest || null, year: latest ? null : year, cls: '' }) + '<div class="cap"><div class="y">' + esc(f.make) + ' · ' + f.y0 + '–' + (f.y1 >= NOW_Y ? 'present' : f.y1) + '</div><h1>' + esc(f.name) + '</h1>' + (f.cls ? '<div class="tr">' + esc(f.cls) + '</div>' : '') + '</div></div><div class="' + W + '">';
        h += '<div class="stats" style="--n:' + (f.n ? 3 : 2) + ';margin-top:18px"><div><b>' + f.years.length + '</b><span>Model years</span></div><div><b>' + (gl.length || '—') + '</b><span>Generations</span></div>' + (f.n ? '<div><b>' + D.fmt.n(f.n) + '</b><span>EPA configurations</span></div>' : '') + '</div>';
        if (gl.length) {
          h += '<div class="sec"><div class="sech"><h2>Generations</h2>' + (gl.length > 1 ? '<button class="lnk" id="fCmp">Compare</button>' : '') + '</div><div class="gtl bleed">' + gl.map(g => '<button class="gcard" data-g="' + esc(g.slug) + '">' + img({ famId, gen: g, cls: 'thumb' }) + '<b>' + esc(g.label) + '</b><span>' + yrsTxt(g) + '</span></button>').join('') + '</div><p class="tiny dim3" style="margin:6px 0 0">From Wikipedia: <a href="' + esc(G.url || '') + '" target="_blank" rel="noopener">' + esc(G.title || '') + '</a> (CC BY-SA 4.0)' + (G.src === 'wikipedia' ? ', read on this device' : '') + '. Photos from Wikimedia Commons, credited on each.</p></div>';
        } else h += '<div class="note" style="margin-top:16px">' + D.ic('info') + '<span>' + (G && G.error ? 'Generation info couldn\'t be loaded (' + esc(G.error) + ').' : 'No generation breakdown found for this model yet. Model years are still listed below.') + '</span></div>';
        h += '<div class="sec"><div class="sech"><h2>Model years</h2></div><div class="ygrid">' + f.years.slice().reverse().map(y => '<button data-y="' + y + '"' + (y === year ? ' class="on"' : '') + '>' + y + '</button>').join('') + '</div></div>';
        const ref = (D.VEH || []).filter(v => D.vds.compact(v.make).replace('mercedesamg', 'mercedesbenz') === D.vds.compact(f.make).replace('mercedesamg', 'mercedesbenz') && (D.vds.compact(v.model).startsWith(D.vds.compact(f.name)) || D.vds.compact(f.name).startsWith(D.vds.compact(v.model))));
        if (ref.length) h += '<div class="sec"><div class="sech"><h2>Performance figures</h2><span class="dim small">Reference sheet</span></div>' + ref.map(v => '<button class="vpick" data-act="openVeh" data-id="' + v.id + '">' + D.ui.carImg({ vid: v.id, cls: 'thumb', label: false }) + '<div class="grow"><div style="font-weight:650">' + esc(v.model + (v.trim !== 'Base' ? ' ' + v.trim : '')) + '</div><div class="small dim">' + (v.yrs[0] === v.yrs[1] ? v.yrs[0] : v.yrs[0] + '–' + v.yrs[1]) + ' · ' + [v.hp ? D.fmt.power(v.hp) : null, v.z60 ? v.z60 + ' s 0–' + (v.z62 ? 62 : 60) : null].filter(Boolean).join(' · ') + '</div></div>' + D.ic('chev', 'chev') + '</button>').join('') + '</div>';
        h += '<div class="g2" style="margin:22px 0 30px"><button class="btn" id="fAdd">' + D.ic('plus') + 'I own one</button><button class="btn ghost" id="fFix">' + D.ic('flag') + 'Report an error</button></div></div>';
        api.body.innerHTML = h;
        const $ = s => api.body.querySelector(s);
        api.body.querySelectorAll('[data-g]').forEach(b => b.onclick = () => genPage(famId, b.dataset.g));
        api.body.querySelectorAll('[data-y]').forEach(b => b.onclick = () => yearPage(famId, +b.dataset.y));
        if ($('#fCmp')) $('#fCmp').onclick = () => compareGens(famId);
        $('#fAdd').onclick = () => D.add.pickYear(f, f.years);
        $('#fFix').onclick = () => correction({ kind: 'family', famId, label: f.make + ' ' + f.name });
      })();
    } });
  }

  /* ---------- generation page ---------- */
  async function genPage(famId, slug) {
    const I = await D.vds.index(), f = I.famById[famId]; if (!f) return;
    const G = await D.vds.gens(famId).catch(() => null); const g = G && G.gens.find(x => x.slug === slug); if (!g) return familyPage(famId);
    const snap = D.add.genSnap(g, G);
    D.ui.push({ title: '', over: true, render: api => {
      const ys = f.years.filter(y => g.years && y >= g.years[0] && y <= (g.years[1] || NOW_Y + 1));
      const fact = (k, n) => g[k] && g[k].length ? '<div class="li"><div class="grow dim" style="flex:0 0 34%">' + n + '</div><div class="v wrap">' + g[k].slice(0, 8).map(esc).join('<br>') + '</div></div>' : '';
      let h = '<div class="hero">' + img({ famId, gen: g, cls: '' }) + '<div class="cap"><div class="y">' + esc(f.make + ' ' + f.name) + ' · ' + yrsTxt(g) + '</div><h1>' + esc(g.label) + '</h1>' + (g.alt && g.alt.length ? '<div class="tr">' + esc(g.alt.join(' · ')) + '</div>' : g.ord ? '<div class="tr">' + D.wikigen.ordinal(g.ord) + ' generation</div>' : '') + '</div></div><div class="' + W + '">';
      if (g.photo) h += '<p class="tiny dim3" style="margin:8px 0 0">Photo: ' + esc((g.photo.author ? g.photo.author + ' · ' : '') + g.photo.license) + ' · <a href="' + esc(g.photo.page) + '" target="_blank" rel="noopener">Wikimedia Commons</a> · representative of this generation</p>';
      h += '<div class="sec"><div class="sech"><h2>Model years</h2><span class="dim small">' + esc(g.yearsBasis || '') + '</span></div>' + (ys.length ? '<div class="ygrid">' + ys.slice().reverse().map(y => '<button data-y="' + y + '">' + y + '</button>').join('') + '</div>' : '<p class="small dim">No EPA records for this generation\'s years (it may predate 1984 or not have been sold in the US).</p>') + '</div>';
      h += '<div class="sec"><div class="sech"><h2>About this generation</h2></div><div class="list">' + (g.productionText ? '<div class="li"><div class="grow dim" style="flex:0 0 34%">Production</div><div class="v wrap">' + esc(g.productionText) + '</div></div>' : '') + (g.modelYearsText ? '<div class="li"><div class="grow dim" style="flex:0 0 34%">Model years</div><div class="v wrap">' + esc(g.modelYearsText) + '</div></div>' : '') + fact('body', 'Body styles') + fact('layout', 'Layout') + fact('engine', 'Engines') + fact('motor', 'Electric motors') + fact('transmission', 'Transmissions') + fact('battery', 'Battery') + fact('range', 'Range') + fact('wheelbase', 'Wheelbase') + fact('length', 'Length') + fact('width', 'Width') + fact('weight', 'Curb weight') + fact('assembly', 'Assembly') + '</div><p class="tiny dim3" style="margin:8px 2px 0">As published on <a href="' + esc(snap.url) + '" target="_blank" rel="noopener">Wikipedia</a> (CC BY-SA 4.0) for the generation as a whole; individual cars vary by market and trim.' + (g.engineCodes && g.engineCodes.length ? ' Engine codes: ' + esc(g.engineCodes.join(', ')) + '.' : '') + '</p></div>';
      h += '<div id="gEpa"></div>';
      h += '<div class="g2" style="margin:22px 0 30px"><button class="btn" id="gAdd">' + D.ic('plus') + 'I own one</button><button class="btn ghost" id="gFix">' + D.ic('flag') + 'Report an error</button></div></div>';
      api.body.innerHTML = h;
      api.body.querySelectorAll('[data-y]').forEach(b => b.onclick = () => yearPage(famId, +b.dataset.y, g));
      api.body.querySelector('#gAdd').onclick = () => ys.length ? D.add.pickYear(f, ys, g) : D.add.manual({ make: f.make, model: f.name, gen: snap, famId });
      api.body.querySelector('#gFix').onclick = () => correction({ kind: 'generation', famId, gen: g.slug, label: f.make + ' ' + f.name + ' ' + g.label });
      genEpaSummary(famId, ys).then(x => { const e = api.body.querySelector('#gEpa'); if (e && x) e.innerHTML = x; });
    } });
  }
  async function genEpaSummary(famId, ys) {
    if (!ys.length) return '';
    const all = (await Promise.all(ys.map(y => D.vds.configs(famId, y).catch(() => [])))).flat(); if (!all.length) return '';
    const eng = {}; all.forEach(c => { const t = D.vds.engineText(c); eng[t] = (eng[t] || 0) + 1; });
    const mpg = all.filter(c => c.mpg && c.mpg[2] && !c.mpge).map(c => c.mpg[2]), evr = all.filter(c => c.evr).map(c => c.evr);
    return '<div class="sec"><div class="sech"><h2>In the EPA catalog</h2><span class="dim small">' + all.length + ' configurations</span></div><div class="list">' +
      '<div class="li"><div class="grow dim" style="flex:0 0 34%">Engines</div><div class="v wrap">' + Object.keys(eng).map(esc).join('<br>') + '</div></div>' +
      (mpg.length ? '<div class="li"><div class="grow dim" style="flex:0 0 34%">Combined economy</div><div class="v">' + D.fmt.econ(Math.min(...mpg)) + ' to ' + D.fmt.econ(Math.max(...mpg)) + '</div></div>' : '') +
      (evr.length ? '<div class="li"><div class="grow dim" style="flex:0 0 34%">Electric range</div><div class="v">' + D.fmt.range(Math.min(...evr)) + ' to ' + D.fmt.range(Math.max(...evr)) + '</div></div>' : '') +
      '</div><p class="tiny dim3" style="margin:8px 2px 0">Range across this generation\'s US-market configurations, calculated by DRIVE from EPA records.</p></div>';
  }
  async function yearPage(famId, year, gen) { return D.add.chooseConfig(famId, year, { gen, browse: true }); }

  /* ---------- generation comparison ---------- */
  async function compareGens(famId) {
    const I = await D.vds.index(), f = I.famById[famId]; const G = await D.vds.gens(famId); const gl = (G.gens || []).filter(g => g.years);
    const pick = {}; // gen slug → selected model year
    D.ui.push({ title: f.make + ' ' + f.name + ' · generations', render: api => {
      const cols = gl.map(g => {
        const ys = f.years.filter(y => y >= g.years[0] && y <= (g.years[1] || NOW_Y + 1)); const sel = pick[g.slug] || null;
        const line = (n, v) => '<div class="gc-r"><span>' + n + '</span><b>' + (v && v.length ? v.slice(0, 4).map(esc).join('<br>') : '<i class="dim3">—</i>') + '</b></div>';
        return '<div class="gcol">' + img({ famId, gen: g, cls: 'thumb' }) + '<h3>' + esc(g.label) + '</h3><div class="small dim">' + yrsTxt(g) + '</div>' +
          (ys.length ? '<div class="gc-ys">' + ys.map(y => '<button data-gy="' + esc(g.slug) + '|' + y + '" class="' + (sel === y ? 'on' : '') + '">' + String(y).slice(2) + '</button>').join('') + '</div>' : '') +
          '<div class="gc-epa" data-epa="' + esc(g.slug) + '"></div>' +
          line('Engines', g.engine) + line('Transmissions', g.transmission) + line('Layout', g.layout) + line('Curb weight', g.weight) + line('Length', g.length) + line('Body styles', g.body) + '</div>';
      }).join('');
      api.body.innerHTML = '<div class="gcmp">' + cols + '</div><div class="' + W + '"><p class="tiny dim3" style="margin:10px 0 30px">Generation facts from Wikipedia (<a href="' + esc(G.url || '') + '" target="_blank" rel="noopener">' + esc(G.title || '') + '</a>, CC BY-SA 4.0). Pick a model year to see its EPA-listed engines and economy. Scroll sideways to compare.</p></div>';
      api.body.querySelectorAll('[data-gy]').forEach(b => b.onclick = async () => {
        const [slug, y] = b.dataset.gy.split('|'); pick[slug] = pick[slug] === +y ? null : +y; api.refresh();
      });
      Object.entries(pick).forEach(async ([slug, y]) => {
        if (!y) return; const L = await D.vds.configs(famId, y).catch(() => []); const el = api.body.querySelector('[data-epa="' + slug + '"]'); if (!el) return;
        const mpg = L.filter(c => c.mpg && c.mpg[2]).map(c => c.mpg[2]);
        el.innerHTML = '<div class="gc-r"><span>' + y + ' (EPA)</span><b>' + [...new Set(L.map(c => D.vds.engineText(c)))].map(esc).join('<br>') + (mpg.length ? '<br><small>' + D.fmt.econ(Math.min(...mpg)) + '–' + D.fmt.econ(Math.max(...mpg)) + ' combined</small>' : '') + '</b></div>';
      });
    } });
  }

  /* ---------- catalog-wide rankings (EPA measurements) ---------- */
  let RK = null, rkP = null;
  // Says which sources the loaded catalog actually came from
  function srcNote(I) {
    const S = (I.raw && I.raw.source) || {}, L = [];
    if (S.epa) L.push('US EPA / DOE fuel economy data (' + (I.counts.configs ? D.fmt.n(I.counts.configs) + ' configurations, ' : '') + 'US market, 1984 on)');
    if (S.wiki) L.push('model generations and years from Wikipedia');
    L.push('NHTSA vPIC for VINs', 'performance figures from the DRIVE reference sheet');
    return 'Catalog: ' + L.join(', ') + '. ' + (S.epa ? '' : 'Engine and economy data from the EPA isn\'t loaded yet, so most models list no configurations. ') + 'Coverage of other markets and older cars is limited.';
  }
  async function rankData() {
    if (RK) return RK;
    if (!rkP) rkP = (async () => { const I = await D.vds.index(); const r = await fetch('data/catalog/rank.json'); if (!r.ok) throw new Error('Economy rankings need the EPA fuel economy catalog, which isn\'t loaded in this version yet. Performance rankings still work.'); const j = await r.json(); j.famIds = I.raw.fams.map(f => f[0]); RK = j; return j; })();
    return rkP;
  }
  const EM = [
    { id: 'comb', n: 'Fuel economy', col: 2, fmt: (v, r) => D.fmt.econ(v, r[13]), note: 'EPA combined (MPGe for EVs, which are ranked separately)', filter: r => r[2] > 0 },
    { id: 'evr', n: 'Electric range', col: 5, fmt: v => D.fmt.range(v), note: 'EPA-rated range', filter: r => r[5] > 0 },
    { id: 'hwy', n: 'Highway economy', col: 4, fmt: (v, r) => D.fmt.econ(v, r[13]), note: 'EPA highway', filter: r => r[4] > 0 },
    { id: 'displ', n: 'Largest engines', col: 6, fmt: v => v.toFixed(1) + ' L', note: 'EPA-listed displacement', filter: r => r[6] > 0 }
  ];
  const EF = { year: '', make: '', cls: '', drive: '', fuel: '', asp: '', cyl: '', trans: '', ev: 'ice' };
  async function epaRankView(el, metric) {
    const M = EM.find(x => x.id === metric) || EM[0];
    el.innerHTML = skel(5);
    let R; try { R = await rankData(); } catch (e) { el.innerHTML = '<div class="note warn">' + D.ic('warn') + '<span>' + esc(e.message) + '</span></div>'; return; }
    const I = await D.vds.index();
    let rows = R.rows.filter(M.filter);
    if (M.id === 'comb' || M.id === 'hwy') rows = rows.filter(r => EF.ev === 'ev' ? r[13] : !r[13]);
    if (EF.year) rows = rows.filter(r => r[1] === +EF.year);
    if (EF.make) rows = rows.filter(r => R.famIds[r[0]].startsWith(EF.make + '/'));
    if (EF.cls) rows = rows.filter(r => R.vclass[r[12]] === EF.cls);
    if (EF.drive) rows = rows.filter(r => r[9] === EF.drive || (EF.drive === 'A' && r[9] === '4'));
    if (EF.fuel) rows = rows.filter(r => r[10] === EF.fuel);
    if (EF.asp) rows = rows.filter(r => EF.asp === 'N' ? !r[8] : String(r[8]).includes(EF.asp));
    if (EF.cyl) rows = rows.filter(r => r[7] === +EF.cyl);
    if (EF.trans) rows = rows.filter(r => r[11] === EF.trans);
    // one row per family-year-engine (EPA lists body/variant duplicates); keep the best value
    const best = {}; rows.forEach(r => { const k = r[0] + '|' + r[1] + '|' + r[6] + '|' + r[8] + '|' + r[10]; if (!best[k] || r[M.col] > best[k][M.col]) best[k] = r; });
    const L = Object.values(best).sort((a, b) => b[M.col] - a[M.col]);
    const sel = (id, label, opts) => '<select class="inp sm" data-ef="' + id + '"><option value="">' + label + '</option>' + opts.map(([v, n]) => '<option value="' + esc(v) + '"' + (String(EF[id]) === String(v) ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select>';
    const years = [...new Set(R.rows.map(r => r[1]))].sort((a, b) => b - a);
    let h = '<div class="efil">' + sel('year', 'Any year', years.map(y => [y, y])) + sel('make', 'Any make', I.makes.map(m => [m.id, m.name])) + sel('cls', 'Any class', R.vclass.filter(Boolean).sort().map(c => [c, c])) + sel('drive', 'Any drive', [['F', 'FWD'], ['R', 'RWD'], ['A', 'AWD / 4WD']]) + sel('fuel', 'Any fuel', [['G', 'Gasoline'], ['D', 'Diesel'], ['H', 'Hybrid'], ['P', 'Plug-in hybrid'], ['E', 'Electric']]) + sel('asp', 'Any aspiration', [['N', 'Naturally aspirated'], ['T', 'Turbocharged'], ['S', 'Supercharged']]) + sel('cyl', 'Any cylinders', [[3, '3'], [4, '4'], [5, '5'], [6, '6'], [8, '8'], [10, '10'], [12, '12'], [16, '16']]) + sel('trans', 'Any gearbox', [['M', 'Manual'], ['A', 'Automatic'], ['D', 'Automated manual / DCT'], ['C', 'CVT']]) + '</div>';
    if (M.id === 'comb' || M.id === 'hwy') h += '<div class="seg" id="efEv" style="margin:8px 0">' + [['ice', 'Gas, diesel & hybrid'], ['ev', 'Electric (MPGe)']].map(([k, n]) => '<button data-ev="' + k + '" class="' + (EF.ev === k ? 'on' : '') + '">' + n + '</button>').join('') + '</div>';
    h += '<p class="small dim" style="margin:6px 0 10px"><b style="color:var(--ink)">' + D.fmt.n(L.length) + '</b> eligible configurations · ' + esc(M.note) + '</p>';
    h += L.slice(0, 50).map((r, i) => { const f = I.famById[R.famIds[r[0]]]; return '<button class="rk" data-rf="' + esc(f.id) + '" data-ry="' + r[1] + '"><span class="p">' + (i + 1) + '</span>' + img({ famId: f.id, year: r[1], cls: 'thumb' }) + '<div class="grow"><div style="font-weight:650;font-size:14.5px">' + esc(r[1] + ' ' + f.make + ' ' + f.name) + '</div><div class="small dim">' + esc([r[6] ? r[6].toFixed(1) + ' L' : null, r[7] ? r[7] + ' cyl' : null, r[8] === 'T' ? 'turbo' : r[8] === 'S' ? 'supercharged' : null, { F: 'FWD', R: 'RWD', A: 'AWD', '4': '4WD' }[r[9]], R.vclass[r[12]]].filter(Boolean).join(' · ')) + '</div></div><b class="v">' + M.fmt(r[M.col], r) + '</b></button>'; }).join('');
    h += '<p class="tiny dim3" style="margin:14px 0 30px">US-market vehicles in the EPA / DOE fuel economy database only. Rankings include only configurations with this measurement; nothing is estimated.</p>';
    el.innerHTML = h;
    el.querySelectorAll('[data-ef]').forEach(s => s.onchange = () => { EF[s.dataset.ef] = s.value; epaRankView(el, metric); });
    el.querySelectorAll('#efEv [data-ev]').forEach(b => b.onclick = () => { EF.ev = b.dataset.ev; epaRankView(el, metric); });
    el.querySelectorAll('[data-rf]').forEach(b => b.onclick = () => familyPage(b.dataset.rf, +b.dataset.ry));
  }
  // "How does my car rank?" against comparable cars, on EPA measurements
  async function myRank(car) {
    const R = await rankData(); const I = await D.vds.index(); const cf = car.cfg && car.cfg.c; if (!cf || !car.cfg.famId) return null;
    const fi = R.famIds.indexOf(car.cfg.famId); const me = R.rows.find(r => r[0] === fi && r[1] === car.year && r[14] === cf.k); if (!me || !me[2]) return null;
    const pool = R.rows.filter(r => r[2] && r[13] === me[13]);
    const groups = [
      ['Other ' + car.year + ' vehicles', r => r[1] === me[1]],
      ['Other ' + I.makeById[car.cfg.makeId].name + ' vehicles', r => R.famIds[r[0]].startsWith(car.cfg.makeId + '/')],
      ['Other ' + (R.vclass[me[12]] || 'same-class').toLowerCase() + ' (' + car.year + ')', r => r[12] === me[12] && r[1] === me[1]],
      [(me[8] === 'S' ? 'Other supercharged ' : me[8] === 'T' ? 'Other turbocharged ' : 'Other ') + (me[7] ? me[7] + '-cylinder' : '') + ' vehicles', r => r[7] === me[7] && r[8] === me[8]]
    ];
    return groups.map(([n, fn]) => { const L = pool.filter(fn); const better = L.filter(r => r[2] > me[2]).length; return { n, count: L.length, pos: better + 1 }; }).filter(g => g.count > 1).map(g => Object.assign(g, { val: me[2], mpge: me[13] }));
  }

  /* ---------- corrections & submissions ---------- */
  function correction(target) {
    const s = D.sheet({ title: 'Report an error', html: '<p class="dim small" style="margin-top:0">' + esc(target.label) + '. Reports go to a private review queue; nothing changes for anyone until a reviewer checks the source.</p><div class="field"><label>What\'s wrong?</label><select class="inp" id="crK"><option value="spec">A specification</option><option value="photo">The photo (wrong car, generation or year)</option><option value="generation">Generation or years</option><option value="missing">A missing model, year or configuration</option><option value="other">Something else</option></select></div><div class="field"><label>Details</label><textarea class="inp" id="crT" rows="3" style="height:auto;padding:12px 14px" placeholder="e.g. 2013 S4 has a supercharged 3.0, not turbo"></textarea></div><div class="field"><label>Source (optional link)</label><input class="inp" id="crS" placeholder="https://"></div><button class="btn block" id="crGo">Send report</button>' });
    s.body.querySelector('#crGo').onclick = async () => {
      const t = s.body.querySelector('#crT').value.trim(); if (!t) return;
      const src = s.body.querySelector('#crS').value.trim();
      const item = await D.vds.submit('correction', Object.assign({}, target, { what: s.body.querySelector('#crK').value, text: t.slice(0, 800), source: /^https?:\/\//.test(src) ? src.slice(0, 300) : null }));
      s.close(); D.toast(item.sent ? 'Thanks. Sent for review.' : 'Saved. It\'s sent when the DRIVE network is connected.', 'check');
    };
  }

  /* ---------- developer diagnostics ---------- */
  function diagPage() {
    D.ui.push({ title: 'Vehicle database', render: async api => {
      api.body.innerHTML = '<div class="' + W + '">' + skel(6) + '</div>';
      const x = await D.vds.diagnostics();
      const row = (k, v) => '<div class="li"><div class="grow dim">' + k + '</div><div class="v">' + v + '</div></div>';
      const pct = v => v == null ? '—' : Math.round(v * 100) + '%';
      const pr = p => (p.ok + p.fail) ? Math.round(p.ok / (p.ok + p.fail) * 100) + '% of ' + (p.ok + p.fail) + (p.err ? ' · last error: ' + esc(p.err) : '') : 'no requests yet';
      let h = '<div class="' + W + '"><p class="tiny dim3" style="margin:6px 0 14px">Developer view. Counts are from the catalog files this device has loaded and this session\'s requests.</p>';
      h += '<div class="kick" style="margin-bottom:6px">Catalog</div><div class="list">' + row('Version', esc(x.catalog.version || '—')) + row('Manufacturers', D.fmt.n(x.catalog.makes)) + row('Model families', D.fmt.n(x.catalog.families)) + row('Model-year combinations', D.fmt.n(x.catalog.modelYears)) + row('Configurations', D.fmt.n(x.catalog.configs)) + row('Source rows (EPA)', D.fmt.n(x.catalog.rows)) + (x.catalog.error ? row('Error', esc(x.catalog.error)) : '') + '</div>';
      h += '<div class="kick" style="margin:18px 0 6px">Generations & imagery</div><div class="list">' + row('Families with generations (pre-built)', x.gens.families) + row('Generations', x.gens.generations) + row('Generation photos (licensed)', x.gens.photos) + row('Fetched on this device', x.gens.runtime) + row('Reference-sheet photos', x.reference.photos) + row('Records with performance figures', x.reference.perf + ' (reference sheet)') + row('Built', esc((x.gens.built || '—').slice(0, 10))) + '</div>';
      h += '<div class="kick" style="margin:18px 0 6px">Providers</div><div class="list">' + Object.entries(x.providers).map(([k, p]) => row(esc(p.name || k) + (p.enabled === false ? ' <span class="src">OFF</span>' : ''), p.enabled === false ? 'Not configured (needs a server-side proxy)' : pr(p))).join('') + '</div>';
      h += '<div class="kick" style="margin:18px 0 6px">Cache</div><div class="list">' + row('Hit rate (this session)', pct(x.cache.hitRate)) + row('Memory / device / server / stale', [x.cache.st.mem, x.cache.st.device, x.cache.st.server, x.cache.st.stale].join(' / ')) + row('Misses', x.cache.st.miss) + row('Device cache entries', x.cache.entries) + '</div><button class="btn sm ghost" id="dgClr" style="margin-top:8px">Clear device cache</button>';
      h += '<div class="kick" style="margin:18px 0 6px">Review queue (this device)</div>' + (x.queue.length ? '<div class="list">' + x.queue.slice(-20).reverse().map(q => row(esc(q.kind) + ' · ' + D.fmt.date(q.t), esc(JSON.stringify(q.payload).slice(0, 90)) + (q.sent ? ' <span class="src">SENT</span>' : ''))).join('') + '</div>' : '<p class="small dim">No missing-car submissions or corrections.</p>');
      h += '<div class="kick" style="margin:18px 0 6px">Conflicting specifications</div>' + (x.conflicts.length ? '<div class="list">' + x.conflicts.map(c => row(esc(c.label), esc(c.a.src + ': ' + c.a.v + ' · ' + c.b.src + ': ' + c.b.v))).join('') + '</div>' : '<p class="small dim">None detected on this device.</p>');
      h += '<div class="kick" style="margin:18px 0 6px">Inspect a record</div><div class="search"><span>' + D.ic('search') + '</span><input class="inp" id="dgQ" placeholder="e.g. 2013 Audi S4"></div><div id="dgR"></div><div style="height:30px"></div></div>';
      api.body.innerHTML = h;
      api.body.querySelector('#dgClr').onclick = async () => { await D.vds.clearCache(); D.toast('Device cache cleared', 'check'); api.refresh(); };
      api.body.querySelector('#dgQ').onchange = async e => {
        const R = await D.vds.search(e.target.value, { limit: 1 }); const r = R[0]; const out = api.body.querySelector('#dgR'); if (!r) { out.innerHTML = '<p class="small dim">No match</p>'; return; }
        const y = r.year || r.fam.y1; const L = await D.vds.configs(r.fam.id, y); const G = await D.vds.genFor(r.fam.id, y);
        out.innerHTML = '<pre class="dgpre">' + esc(JSON.stringify({ family: r.fam, year: y, generations: G.hit.map(g => ({ slug: g.slug, label: g.label, years: g.years, basis: g.yearsBasis, photo: g.photo ? g.photo.file : null })), configurations: L }, null, 1)).slice(0, 12000) + '</pre>';
      };
    } });
  }

  D.cat = { exploreView, makeEnc, familyPage, genPage, compareGens, epaRankView, EM, myRank, correction, diagPage, rankData, allMakes };
})(window.D);
