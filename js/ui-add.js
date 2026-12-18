/* DRIVE — Add a vehicle: VIN (type, paste or scan) · search · browse by manufacturer or year · can't find it.
 * Every path ends on the same confirmation screen. Data comes from D.vds (EPA catalog, NHTSA vPIC,
 * Wikipedia generations, DRIVE reference sheet); nothing is guessed: when a trim or generation can't be
 * identified the owner chooses, and the car records which facts came from where. */
(function (D) {
  'use strict';
  const esc = s => D.esc(s), W = 'wrapx', NOW_Y = new Date().getFullYear();
  const V = () => D.vds;
  const recent = () => D.S.addRecent = D.S.addRecent || [];
  const favs = () => D.S.favMakes = D.S.favMakes || [];
  const yrsTxt = g => g && g.years ? g.years[0] + '–' + (g.years[1] && g.years[1] <= NOW_Y ? g.years[1] : 'present') : '';
  const rangeTxt = f => f.y0 === f.y1 ? '' + f.y0 : f.y0 + '–' + (f.y1 >= NOW_Y ? f.y1 : f.y1);
  const skel = n => Array.from({ length: n || 4 }, () => '<div class="skrow"><i></i><div><b></b><s></s></div></div>').join('');

  /* ---------- images for catalog entries (hydrated asynchronously) ---------- */
  function catImg(o) {
    // o: { famId, year, gen, cls }
    const g = o.gen;
    if (g && g.photo) return photoHTML(g.photo, o.cls, g.label, /\bwide\b/.test(o.cls || ''), D.vds.famLook(o.famId, g));
    // only large images may look the model up on Wikipedia live; list thumbnails use the bundled data (keeps typing cheap)
    return '<div class="ph-img art ' + (o.cls || '') + '" data-hydf="' + esc([o.famId, o.year || '', g ? g.slug : ''].join('|')) + '"' + (/\bwide\b/.test(o.cls || '') ? ' data-live="1"' : '') + '>' + (() => { const L = D.vds.famLook(o.famId, g); return D.ui.silHTML(o.body || L.body, L.name); })() + '</div>';
  }
  // list thumbnails use Wikimedia's 250px size (the size articles use, so usually already cached)
  const small = u => u && /\/500px-/.test(u) ? u.replace('/500px-', '/250px-') : u;
  // p: a generation photo (gen.json) or a family photo (photos.json, basis 'family'); label says which it shows
  function photoHTML(p, cls, genLabel, credit, look) {
    const thumbish = /\b(thumb|tile)\b/.test(cls || ''), fam = p.basis === 'family';
    p = D.vds.localize(p);
    const set = p.t500 && !p.local && !thumbish ? esc(p.t500) + ' 500w, ' + esc(p.t960) + ' 960w' + (p.t1280 ? ', ' + esc(p.t1280) + ' 1280w' : '') : '';
    const what = fam ? D.vds.famLabel(p) : genLabel ? D.genName(genLabel) : '';
    return '<div class="ph-img rep ' + (cls || '') + '"' + (look ? ' data-body="' + esc(look.body || '') + '" data-name="' + esc(look.name || '') + '"' : '') + '><img src="' + esc(thumbish ? (p.local ? p.t500 : small(p.t500)) || p.t960 : p.t960 || p.src) + '"' + (p.remote ? ' data-remote="' + esc(thumbish ? p.remote.t500 : p.remote.t960) + '"' : '') + (set ? ' srcset="' + set + '" sizes="' + (thumbish ? '180px' : '(max-width: 600px) 100vw, 600px') + '"' : '') + ' alt="' + esc(what || 'Vehicle') + '" loading="lazy" decoding="async" onerror="D.ui.imgFail(this)">' + (credit ? '<div class="cr">' + esc('Representative' + (what ? ' · ' + what : '') + ' · ' + (p.author ? p.author + ' · ' : '') + p.license) + '</div>' : '') + '</div>';
  }
  async function hydrateF(el) {
    const [famId, year, slug] = el.dataset.hydf.split('|'), live = !!el.dataset.live; el.removeAttribute('data-hydf');
    try {
      const G = await V().gens(famId, { noFetch: !live });
      const cls = [...el.classList].filter(c => !['ph-img', 'art'].includes(c)).join(' ');
      const famFallback = async () => {
        // a DRIVE reference photo of this model that fits the year, else the family's representative photo
        const I = await V().index(), f = I.famById[famId]; if (!el.isConnected) return;
        const r = f && f.refs && f.refs.map(id => D.vById(id)).find(r => r && D.PHOTOS && D.PHOTOS[r.id] && (!year || (+year >= r.yrs[0] && +year <= r.yrs[1])));
        if (r) { el.outerHTML = D.ui.carImg({ vid: r.id, cls, label: false }); return; }
        const p = await V().famPhoto(famId); if (p && el.isConnected) el.outerHTML = photoHTML(p, cls, null, live, D.vds.famLook(famId, null));
      };
      if (!G || !G.gens || !G.gens.length) return famFallback();
      let g = slug ? G.gens.find(x => x.slug === slug) : null;
      if (!g && year) { const h = D.wikigen.yearToGens(G.gens, +year); if (h.length === 1) g = h[0]; }
      if (!g && !year && !slug) g = G.gens.slice().reverse().find(x => x.photo || x.image);
      if (!g) return famFallback();
      let p = g.photo; if (!p && g.image) p = await V().commonsPhoto(g.image).catch(() => null);
      if (!p) return; // a known generation with no photo of its own keeps its silhouette: never show another generation's car
      if (!el.isConnected) return;
      el.outerHTML = photoHTML(p, cls, g.label, live, D.vds.famLook(famId, g));
    } catch (e) { }
  }
  async function hydrateC(el) {
    const id = el.dataset.hydc; el.removeAttribute('data-hydc');
    const c = D.S.cars.find(x => x.id === id) || (D.add._draft && D.add._draft.id === id ? D.add._draft : null); if (!c) return;
    try {
      const p = await V().photo(c); if (!p || !el.isConnected || p.own) return;
      if (p.basis === 'generation' && c.cfg) { const G = await V().genFor(c.cfg.famId, c.year); const g = G.hit.length === 1 ? G.hit[0] : null; if (g && (!c.cfg.gen || c.cfg.gen.slug === g.slug)) { c.cfg.gen = Object.assign({}, c.cfg.gen || genSnap(g, G.all), { photo: g.photo || { t960: p.src, t500: (p.srcset || '').split(' ')[0], author: p.credit, license: '', page: p.page } }); if (D.S.cars.includes(c)) D.save(); } }
      const cls = [...el.classList].filter(c => !['ph-img', 'art', 'studio'].includes(c)).join(' ');
      el.outerHTML = '<div class="ph-img rep ' + cls + '"><img src="' + esc(p.src) + '"' + (p.remote ? ' data-remote="' + esc(p.remote) + '"' : '') + (p.srcset ? ' srcset="' + esc(p.srcset) + '" sizes="(max-width: 600px) 100vw, 600px"' : '') + ' alt="' + esc(D.st.carName(c)) + '" loading="lazy" decoding="async" onerror="D.ui.imgFail(this)">' + (el.dataset.cr ? '<div class="cr">' + esc('Representative · ' + (p.genLabel ? D.genName(p.genLabel) + ' · ' : p.famLabel ? p.famLabel + ' · ' : '') + p.credit) + '</div>' : '') + '<div class="ill">REPRESENTATIVE</div></div>';
    } catch (e) { }
  }
  const mo = new MutationObserver(() => { document.querySelectorAll('[data-hydf]').forEach(hydrateF); document.querySelectorAll('[data-hydc]').forEach(hydrateC); });
  function startHydration() { mo.observe(document.body, { childList: true, subtree: true }); document.querySelectorAll('[data-hydf]').forEach(hydrateF); document.querySelectorAll('[data-hydc]').forEach(hydrateC); }

  function genSnap(g, G) {
    if (!g) return null;
    const keep = ['slug', 'label', 'code', 'alt', 'ord', 'years', 'yearsBasis', 'modelYearsText', 'productionText', 'body', 'layout', 'engine', 'transmission', 'wheelbase', 'length', 'width', 'height', 'weight', 'assembly', 'engineCodes', 'photo', 'image', 'article'];
    const o = {}; keep.forEach(k => { if (g[k] != null) o[k] = g[k]; });
    const art = g.article || (G && G.title); o.url = 'https://en.wikipedia.org/wiki/' + encodeURIComponent(String(art || '').replace(/ /g, '_')) + (g.article && G && g.article !== G.title ? '' : g.anchor ? '#' + encodeURIComponent(g.anchor) : '');
    return o;
  }

  /* ---------- entry page ---------- */
  const STEP_L = ['Find your car', 'Pick your version', 'Check and add'];
  const steps = n => '<div class="steps" aria-label="Step ' + n + ' of 3">' + [1, 2, 3].map(i => '<i class="' + (i <= n ? 'on' : '') + '"></i>').join('') + '<span>' + STEP_L[n - 1] + '</span></div>';
  // display order for the make grid: roughly how common each make is on US roads (a UI ordering, not a ranking)
  const POP = ['toyota', 'ford', 'chevrolet', 'honda', 'tesla', 'nissan', 'hyundai', 'kia', 'jeep', 'subaru', 'bmw', 'mercedes-benz', 'lexus', 'mazda', 'volkswagen', 'ram', 'gmc', 'audi', 'dodge', 'porsche', 'acura', 'cadillac', 'volvo', 'mini', 'mitsubishi', 'infiniti', 'genesis', 'lincoln', 'buick', 'chrysler', 'land-rover', 'jaguar', 'alfa-romeo', 'maserati', 'rivian', 'lucid', 'polestar', 'ferrari', 'lamborghini', 'mclaren', 'bentley', 'rolls-royce', 'aston-martin', 'bugatti', 'koenigsegg', 'rimac', 'mercedes-amg'];
  const SHORT = { 'mercedes-benz': 'Mercedes', 'mercedes-amg': 'AMG', 'land-rover': 'Land Rover', 'alfa-romeo': 'Alfa Romeo' };
  const popRank = id => { const i = POP.indexOf(id); return i < 0 ? 999 : i; };
  function popularMakes(I, n) {
    const F = favs();
    const L = I.makes.slice().sort((a, b) => (F.includes(b.id) - F.includes(a.id)) || popRank(a.id) - popRank(b.id) || b.n - a.n || a.name.localeCompare(b.name));
    return n ? L.slice(0, n) : L;
  }
  function open() {
    D.vds.index();
    const pg = D.ui.push({ title: 'Add a vehicle', render: api => {
      let h = '<div class="' + W + ' addw">';
      h += '<h2 class="addh xl">Find your car</h2>';
      h += '<div class="search big" style="margin:0"><span>' + D.ic('search') + '</span><input class="inp" id="aQ" placeholder="Year, make or model" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"><button class="ibtn sm" id="aQx" aria-label="Clear" hidden>' + D.ic('close') + '</button></div>';
      h += '<button class="vinline" id="aVin">' + D.ic('camera') + '<span class="grow">Scan or enter VIN</span><em>Optional</em>' + D.ic('chev', 'chev') + '</button>';
      h += '<div id="aRes"></div></div>';
      api.body.innerHTML = h;
      const $ = s => api.body.querySelector(s), q = $('#aQ'), out = $('#aRes');
      $('#aVin').onclick = () => vinFlow();
      let tm = 0, seq = 0;
      const idle = () => {
        const R = recent();
        $('#aVin').hidden = false;
        let x = '';
        if (R.length) x += '<div class="addsec">Recent</div><div class="chips">' + R.slice(0, 4).map(r => '<button class="chip" data-rq="' + esc(r) + '">' + esc(r) + '</button>').join('') + '</div>';
        x += '<div class="addsec">Manufacturers</div><div class="addmk" id="aMk">' + Array.from({ length: 12 }, () => '<span class="mkt sk"><i></i><b></b></span>').join('') + '</div>';
        x += '<button class="allmk" id="aBrowse">' + D.ic('grid') + '<span class="grow">Search or browse by year</span>' + D.ic('chev', 'chev') + '</button>';
        x += '<p class="addfoot"><button class="lnk" id="aMan">Enter your car manually</button></p>';
        out.innerHTML = x;
        D.vds.index().then(I => {
          if (!out.isConnected || q.value.trim()) return;
          const F = favs(), mk = out.querySelector('#aMk');
          if (mk) mk.innerHTML = popularMakes(I).map(m => '<button class="mkt' + (F.includes(m.id) ? ' fav' : '') + '" data-mk="' + m.id + '">' + D.ui.logo(m.id, m.name) + '<b>' + esc(SHORT[m.id] || m.name) + '</b></button>').join('');
          out.querySelectorAll('[data-mk]').forEach(b => b.onclick = () => makePage(b.dataset.mk));
          if (I.error) out.insertAdjacentHTML('afterbegin', '<div class="note warn" style="margin-top:14px">' + D.ic('warn') + '<span>' + esc(I.error) + '</span></div>');
        });
        out.querySelectorAll('[data-rq]').forEach(b => b.onclick = () => { q.value = b.dataset.rq; run(); });
        out.querySelector('#aBrowse').onclick = () => browse();
        out.querySelector('#aMan').onclick = () => manual({});
      };
      const run = async () => {
        const v = q.value.trim(); $('#aQx').hidden = !v; const my = ++seq;
        if (!v) { idle(); return; }
        $('#aVin').hidden = true;
        if (!out.querySelector('.skrow') && !out.querySelector('.res')) out.innerHTML = '<div style="margin-top:14px">' + skel(4) + '</div>';
        const R = await D.vds.search(v, { limit: 24 }); if (my !== seq) return;
        const P = D.vds.parseQ(v);
        let x = '<div style="height:14px"></div>';
        if (!R.length) x += '<div class="empty sm"><b>No match for “' + esc(v) + '”</b><span>Try just the model name.</span></div>';
        else x += resBest(R[0], P) + (R.length > 1 ? '<div class="reslist">' + R.slice(1).map((r, i) => resRow(r, i + 1, P)).join('') + '</div>' : '');
        x += '<p class="addfoot"><button class="lnk" id="aMan2">Not listed? Enter it manually</button></p>';
        out.innerHTML = x;
        out.querySelectorAll('[data-ri]').forEach(b => b.onclick = () => { rememberQ(v); openResult(R[+b.dataset.ri]); });
        out.querySelector('#aMan2').onclick = () => manual(guessFromQuery(P, R[0]));
      };
      q.oninput = () => { clearTimeout(tm); tm = setTimeout(run, 140); };
      q.onkeydown = e => { if (e.key === 'Enter') { clearTimeout(tm); run(); q.blur(); } };
      $('#aQx').onclick = () => { q.value = ''; run(); q.focus(); };
      idle();
    } });
    return pg;
  }
  function rememberQ(v) { const R = recent(); const i = R.indexOf(v); if (i >= 0) R.splice(i, 1); R.unshift(v); R.length = Math.min(R.length, 8); D.save(); }
  function guessFromQuery(P, r) { return r ? { make: r.fam.make, model: r.fam.name, year: P.year } : { year: P.year, model: P.toks.join(' ') }; }
  function resTitle(r) { const f = r.fam, g = r.gen; return (r.year ? r.year + ' ' : '') + f.make + ' ' + f.name + (g && (r.type === 'gen' || r.type === 'engine') ? ' ' + g.label : ''); }
  function resSub(r, P) {
    const f = r.fam, g = r.gen;
    if (r.type === 'engine') return 'Engine ' + esc((g.engineCodes || []).find(e => D.vds.compact(e).startsWith(D.vds.compact(P.toks.find(t => t.length >= 3) || ''))) || '') + ' · ' + yrsTxt(g);
    if (g) return (r.facelift ? 'Facelift of the ' + esc(g.label) + ' · ' : esc(D.genName(g.label)) + ' · ') + yrsTxt(g);
    if (r.year) return f.cls ? esc(f.cls) : 'Model year ' + r.year;
    return rangeTxt(f);
  }
  function resRow(r, i, P) {
    return '<button class="res vpick" data-ri="' + i + '">' + catImg({ famId: r.fam.id, year: r.year, gen: r.gen, cls: 'thumb' }) + '<div class="grow"><div class="rt">' + esc(resTitle(r)) + '</div><div class="rs">' + resSub(r, P) + '</div></div>' + D.ic('chev', 'chev') + '</button>';
  }
  function resBest(r, P) {
    return '<button class="res best" data-ri="0">' + catImg({ famId: r.fam.id, year: r.year, gen: r.gen, cls: 'wide' }) + '<div class="bt"><div class="grow"><div class="rt">' + esc(resTitle(r)) + '</div><div class="rs">' + resSub(r, P) + '</div></div>' + D.ic('chev', 'chev') + '</div></button>';
  }
  function openResult(r) {
    const f = r.fam;
    if (r.year) return chooseConfig(f.id, r.year, {});
    let ys = f.years;
    if (r.gen && r.gen.years) { const g = r.gen; const w = ys.filter(y => y >= g.years[0] && y <= (g.years[1] || NOW_Y + 1)); if (w.length) ys = w; }
    if (ys.length === 1) return chooseConfig(f.id, ys[0], { gen: r.gen });
    pickYear(f, ys, r.gen);
  }

  /* ---------- year picker ---------- */
  async function pickYear(f, ys, gen) {
    const G = await D.vds.gens(f.id, { noFetch: false }).catch(() => null);
    D.ui.push({ title: f.make + ' ' + f.name, render: api => {
      const gl = G && G.gens && G.gens.length ? G.gens : [];
      let h = '<div class="' + W + '">' + steps(1) + '<div class="kick" style="margin:2px 0 2px">' + esc(f.make.toUpperCase() + ' · ' + f.name.toUpperCase()) + '</div><h2 class="addh" style="margin-top:0">Which year is yours?</h2>';
      const glv = gl.filter(g => g.years && (g.years[1] || NOW_Y) >= f.y0 - 1);
      if (glv.length > 1) {
        h += '<p class="tiny dim3" style="margin:0 2px 6px">Not sure? Tap your generation to see its years</p><div class="gtl bleed" style="margin:0 0 16px">' + glv.map(g => '<button class="gcard' + (gen && gen.slug === g.slug ? ' on' : '') + '" data-g="' + esc(g.slug) + '">' + catImg({ famId: f.id, gen: g, cls: 'thumb' }) + '<b>' + esc(g.label) + '</b><span>' + yrsTxt(g) + '</span></button>').join('') + '</div>';
      }
      h += '<div class="ygrid">' + ys.slice().reverse().map(y => '<button data-y="' + y + '">' + y + '</button>').join('') + '</div>';
      const missing = []; for (let y = f.y0 - 1; y >= Math.max(1981, f.y0 - 3); y--) missing.push(y);
      h += '<p style="text-align:center;margin:18px 0 30px"><button class="lnk" id="pyO">Year not listed? Enter it yourself</button></p></div>';
      api.body.innerHTML = h;
      api.body.querySelectorAll('[data-y]').forEach(b => b.onclick = () => chooseConfig(f.id, +b.dataset.y, { gen: gen && gen.years && +b.dataset.y >= gen.years[0] && +b.dataset.y <= (gen.years[1] || NOW_Y + 1) ? gen : null }));
      api.body.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { const g = gl.find(x => x.slug === b.dataset.g); const w = f.years.filter(y => g.years && y >= g.years[0] && y <= (g.years[1] || NOW_Y + 1)); gen = g; ys = w.length ? w : f.years; api.refresh(); });
      api.body.querySelector('#pyO').onclick = () => manual({ make: f.make, model: f.name });
    } });
  }

  /* ---------- configuration chooser ---------- */
  // Wikipedia infobox lists → choices. Headers like "Petrol:" become the fuel of the rows under them.
  const FUEL_H = [[/petrol|gasoline|gas\b/i, 'Gasoline'], [/diesel/i, 'Diesel'], [/plug-?in/i, 'Plug-in hybrid'], [/hybrid/i, 'Hybrid'], [/electric|ev\b/i, 'Electric'], [/flex|e85/i, 'Flex fuel']];
  function wikiOpts(list, withFuel) {
    const out = [], seen = new Set(); let fuel = null;
    (list || []).forEach(raw => {
      const s = String(raw).replace(/\[\d+\]/g, '').replace(/[,;]\s*$/, '').trim();
      if (!s) return;
      if (/:$/.test(s) && s.length < 40) { const m = FUEL_H.find(([re]) => re.test(s)); fuel = m ? m[1] : null; return; }
      if (s.length < 3 || s.length > 140) return;
      const i = s.indexOf('('), main = (i > 0 ? s.slice(0, i) : s).trim(), sub = i > 0 ? s.slice(i + 1).replace(/\)\s*$/, '').trim() : '';
      const k = D.vds.compact(main + sub); if (seen.has(k)) return; seen.add(k);
      let f = fuel; if (!f && withFuel) { const m = FUEL_H.find(([re]) => re.test(s)); if (m) f = m[1]; }
      const hint = sub.split(/[;,]/).map(x => x.trim()).filter(x => / /.test(x) || /[a-z]/.test(x)).join(' · ');
      out.push({ main, sub, hint, fuel: f, full: s });
    });
    return out.slice(0, 16);
  }
  const dispOf = s => { const m = /(\d\.\d)\s*L\b/i.exec(s || ''); return m ? +m[1] : null; };
  function genFacts(g) {
    const one = (v, n) => (v || []).slice(0, n || 2).map(x => String(x).replace(/[,;]\s*$/, '')).join(' · ');
    return [['Years', yrsTxt(g) + (g.yearsBasis ? ' (' + g.yearsBasis + ')' : '')], ['Body styles', one(g.body, 3)], ['Layout', one(g.layout, 2)], ['Length', one(g.length, 1)], ['Curb weight', one(g.weight, 2)], ['Built in', one((g.assembly || []).map(x => String(x).replace(/\s*\([^)]*\)/g, '')), 2)]].filter(r => r[1]);
  }
  // spec from the chosen (or only) Wikipedia engine / gearbox option, marked as Wikipedia-sourced
  function wikiSpec(e, t) {
    const spec = { srcs: {} };
    if (e) { spec.engine = e.main; spec.srcs.engine = 'wiki'; if (e.fuel) { spec.fuel = e.fuel; spec.srcs.fuel = 'wiki'; } const d = dispOf(e.main); if (d) { spec.disp = d; spec.srcs.disp = 'wiki'; } }
    if (t) { spec.trans = t.main; spec.srcs.trans = 'wiki'; }
    return e || t ? spec : undefined;
  }
  async function chooseConfig(famId, year, opt) {
    opt = opt || {};
    const I = await D.vds.index(), f = I.famById[famId]; if (!f) return manual({});
    const dataP = Promise.all([D.vds.configs(famId, year), D.vds.genFor(famId, year).catch(() => ({ hit: [] }))]).then(x => ({ x }), e => ({ e }));
    const quick = await Promise.race([dataP, new Promise(r => setTimeout(() => r(null), 900))]);
    if (quick && quick.x && !opt.vin) {
      const [L0, G0] = quick.x, h0 = G0 && G0.hit || [];
      const g0 = opt.gen && h0.some(g => g.slug === opt.gen.slug) ? opt.gen : h0.length === 1 ? h0[0] : null;
      const E0 = g0 ? wikiOpts(g0.engine, true) : [], T0 = g0 ? wikiOpts(g0.transmission) : [];
      const nothing = !L0.length && !D.vds.refsFor(f, year).length && h0.length <= 1 && E0.length <= 1 && T0.length <= 1;
      if (nothing) return confirmCar({ src: 'user', make: f.make, makeId: f.makeId, famId, famName: f.name, model: f.name, year, cfg: null, gen: g0 ? genSnap(g0, G0.all) : null, genPick: 'auto', spec: wikiSpec(E0[0], T0[0]) });
    }
    const page = D.ui.push({ title: year + ' ' + f.make + ' ' + f.name, render: api => {
      api.body.innerHTML = '<div class="cfhero" style="margin:0">' + catImg({ famId, year, gen: opt.gen, cls: 'wide' }) + '</div><div class="' + W + '">' + steps(2) + '<h2 class="addh">' + esc(year + ' ' + f.make + ' ' + f.name) + '</h2>' + skel(3) + '</div>';
      load(api);
    } });
    async function load(api) {
      let L = [], G = null, err = null;
      const dr = await dataP; if (dr.e) err = dr.e; else [L, G] = dr.x;
      if (!api.body.isConnected) return;
      const hits = G && G.hit || [];
      let gsel = opt.gen && hits.some(g => g.slug === opt.gen.slug) ? opt.gen : hits.length === 1 ? hits[0] : null;
      const vin = opt.vin || null;
      let pickE = -1, pickT = -1, auto = true;
      const draw = () => {
        const R = D.vds.refsFor(f, year);
        const E = gsel && !L.length ? wikiOpts(gsel.engine, true) : [], T = gsel && !L.length ? wikiOpts(gsel.transmission) : [];
        const wiki = E.length || T.length;
        if (auto) { if (E.length === 1) pickE = 0; if (T.length === 1) pickT = 0; auto = false; }
        const multiFuel = new Set(E.map(o => o.fuel).filter(Boolean)).size > 1;
        let h = '<div class="cfhero" style="margin:0">' + catImg({ famId, year, gen: gsel, cls: 'wide' }) + '</div><div class="' + W + '">' + steps(2);
        h += '<div class="kick" style="margin:2px 0 2px">' + esc(f.make.toUpperCase()) + '</div><h2 class="addh" style="margin:0 0 6px">' + esc(year + ' ' + f.name) + '</h2>';
        if (hits.length > 1) h += '<p class="small" style="margin:0 0 8px">' + year + ' spans more than one generation. <b>Which is yours?</b></p><div class="seg" id="cfG" style="margin-bottom:14px">' + hits.map(g => '<button data-g="' + esc(g.slug) + '" class="' + (gsel && gsel.slug === g.slug ? 'on' : '') + '">' + esc(g.label) + ' <small>' + yrsTxt(g) + '</small></button>').join('') + '</div>';
        else if (gsel) h += '<p class="small dim" style="margin:0 0 14px">' + esc(D.genName(gsel.label)) + ' · ' + yrsTxt(gsel) + '</p>';
        if (vin) h += '<div class="note" style="margin-bottom:12px">' + D.verify.seal() + '<span>Your VIN decodes as a ' + esc([vin.dec.year, vin.dec.make, vin.dec.model, vin.dec.trim].filter(Boolean).join(' ')) + '.' + (L.length ? vin.compat.length ? ' Versions that match it are marked.' : ' None of these match its engine or drive exactly; choose the closest.' : '') + '</span></div>';
        // 1. EPA configurations (exact engine/transmission/drive combinations)
        if (L.length) {
          h += '<h3 class="addq">Which version?</h3><div class="list">';
          const ord = L.map((c, i) => ({ c, i, ok: vin ? vin.compat.includes(c.k) : null })).sort((a, b) => (b.ok === true) - (a.ok === true));
          h += ord.map(({ c, i, ok }) => {
            const t = D.vds.transOf(c.t), mpg = c.mpg && c.mpg[2] ? c.mpg[0] + '/' + c.mpg[1] + ' ' + (c.mpge ? 'MPGe' : 'mpg') : '';
            return '<button class="cfrow' + (ok === false ? ' dimmed' : '') + '" data-ci="' + i + '"><div class="grow"><div class="ct">' + esc(c.m) + (ok ? ' <span class="vtag">Matches VIN</span>' : '') + '</div><div class="cs">' + esc([D.vds.engineText(c), t && t.text, D.vds.driveOf(c.dr)].filter(Boolean).join(' · ')) + '</div><div class="cm">' + esc([mpg, c.evr ? c.evr + ' mi range' : '', c.vc].filter(Boolean).join(' · ')) + '</div></div>' + D.ic('chev', 'chev') + '</button>';
          }).join('') + '</div>';
        }
        // 2. DRIVE reference sheets (one published version each)
        if (R.length && !L.length) {
          h += '<h3 class="addq">Which version?</h3><div class="list">' + R.map(r => '<button class="cfrow" data-ref="' + esc(r.id) + '"><div class="grow"><div class="ct">' + esc(r.model + (r.trim && r.trim !== 'Base' ? ' ' + r.trim : '')) + '</div><div class="cs">' + esc([r.engine, r.trans, r.drive].filter(Boolean).join(' · ')) + '</div><div class="cm">' + esc(r.gen || '') + '</div></div>' + D.ic('chev', 'chev') + '</button>').join('') + '</div>';
        }
        // 3. Wikipedia engine + gearbox lists for the generation
        const showE = E.length > 1, showT = T.length > 1;
        if (wiki) {
          const dd = vin && vin.dec && vin.dec.disp;
          if (showE) h += '<h3 class="addq"' + (R.length ? ' style="margin-top:22px"' : '') + '>' + (R.length ? 'Or choose your engine' : 'Which engine?') + '</h3>';
          if (showE) h += '<div class="wopts" id="cfE">' + E.map((o, i) => { const vm = dd && dispOf(o.main) && Math.abs(dispOf(o.main) - dd) < 0.11; return '<button class="wopt' + (pickE === i ? ' on' : '') + '" data-e="' + i + '"><i></i><div class="grow"><b>' + esc(o.main) + (vm ? ' <span class="vtag">VIN size</span>' : '') + '</b>' + (o.hint || (multiFuel && o.fuel) ? '<small>' + esc([multiFuel ? o.fuel : '', o.hint].filter(Boolean).join(' · ')) + '</small>' : '') + '</div></button>'; }).join('') + '</div>';
          if (showT) h += '<h3 class="addq" style="margin-top:22px">' + (showE || !R.length ? 'Gearbox' : 'Or choose your gearbox') + '</h3><div class="wopts" id="cfT">' + T.map((o, i) => '<button class="wopt' + (pickT === i ? ' on' : '') + '" data-t="' + i + '"><i></i><div class="grow"><b>' + esc(o.main) + '</b>' + (o.hint ? '<small>' + esc(o.hint) + '</small>' : '') + '</div></button>').join('') + '</div>';
        } else if (!L.length && !R.length) {
          h += '<div class="empty sm"><b>' + (hits.length > 1 && !gsel ? 'Choose the generation above' : 'No version list for this model yet') + '</b><span>' + (hits.length > 1 && !gsel ? 'Then pick the engine and gearbox.' : 'You can still add it and enter the engine yourself on the next screen.') + '</span></div>';
        }
        if (err) h += '<div class="note warn">' + D.ic('warn') + '<span>Couldn\'t load versions (' + esc(err.message || 'offline') + ').</span></div>';
        const bar = wiki || (!L.length && !R.length), choice = showE || showT;
        h += bar && !choice && R.length ? '<div style="height:96px"></div>' : '<p style="text-align:center;margin:20px 0 ' + (bar ? '96px' : '30px') + '"><button class="lnk" id="cfMan">My version isn\'t listed</button></p>';
        if (bar) h += '<div class="addbar"><button class="btn block" id="cfGo">' + (choice ? (pickE < 0 && pickT < 0 ? 'Not sure · continue' : 'Continue') : R.length ? 'A different version · continue' : 'Continue') + '</button></div>';
        h += '</div>';
        const sc = api.el.scrollTop; api.body.innerHTML = h; api.el.scrollTop = sc;
        const needGen = () => { if (hits.length > 1 && !gsel) { D.toast('Choose the generation first', 'info'); api.body.querySelector('#cfG').classList.add('shake'); return true; } };
        const base = () => ({ make: f.make, makeId: f.makeId, famId, famName: f.name, year, gen: gsel ? genSnap(gsel, G.all) : null, genPick: hits.length > 1 ? 'user' : 'auto', vin: vin && vin.vin, dec: vin && vin.dec });
        api.body.querySelectorAll('#cfG [data-g]').forEach(b => b.onclick = () => { gsel = hits.find(g => g.slug === b.dataset.g); pickE = pickT = -1; draw(); });
        api.body.querySelectorAll('[data-ci]').forEach(b => b.onclick = () => { if (needGen()) return; const c = L[+b.dataset.ci]; confirmCar(Object.assign(base(), { src: vin ? 'vin' : 'epa', model: c.m, cfg: c, siblings: L })); });
        api.body.querySelectorAll('[data-ref]').forEach(b => b.onclick = () => { if (needGen()) return; const r = D.vById(b.dataset.ref); confirmCar(Object.assign(base(), { src: 'ref', vid: r.id, model: r.model, cfg: null })); });
        api.body.querySelectorAll('[data-e]').forEach(b => b.onclick = () => { pickE = pickE === +b.dataset.e ? -1 : +b.dataset.e; draw(); });
        api.body.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { pickT = pickT === +b.dataset.t ? -1 : +b.dataset.t; draw(); });
        const go = api.body.querySelector('#cfGo');
        if (go) go.onclick = () => {
          if (needGen()) return;
          if (!wiki) return manual(Object.assign(base(), { model: f.name }));
          const spec = wikiSpec(E[pickE], T[pickT]) || { srcs: {} };
          confirmCar(Object.assign(base(), { src: vin ? 'vin' : 'user', model: f.name, cfg: null, spec }));
        };
        if (api.body.querySelector('#cfMan')) api.body.querySelector('#cfMan').onclick = () => manual(Object.assign(base(), { model: f.name }));
      };
      draw();
    }
    return page;
  }

  /* ---------- make page / browse ---------- */
  async function makePage(makeId, year) {
    const I = await D.vds.index(), m = I.makeById[makeId]; if (!m) return;
    let q = '';
    D.ui.push({ title: m.name, render: api => {
      const F = favs(), fav = F.includes(m.id);
      let L = m.fams.slice(); if (year) L = L.filter(f => f.years.includes(year));
      const draw = () => {
        const qq = D.vds.norm(q); const LL = qq ? L.filter(f => D.vds.norm(f.name + ' ' + f.models.join(' ')).includes(qq)) : L;
        const split = LL.length > 6 && !qq;
        const live = split ? LL.filter(f => f.y1 >= NOW_Y - 1).sort((a, b) => b.n - a.n) : LL.slice().sort((a, b) => b.y1 - a.y1 || b.n - a.n), past = split ? LL.filter(f => f.y1 < NOW_Y - 1).sort((a, b) => b.y1 - a.y1 || a.name.localeCompare(b.name)) : [];
        const row = f => '<button class="vpick" data-f="' + esc(f.id) + '">' + catImg({ famId: f.id, cls: 'thumb' }) + '<div class="grow"><div style="font-weight:650">' + esc(f.name) + '</div><div class="small dim">' + (year ? year : rangeTxt(f)) + (f.cls ? ' · ' + esc(f.cls) : '') + '</div></div>' + D.ic('chev', 'chev') + '</button>';
        return (live.length ? '<div class="kick" style="margin:14px 0 6px">' + (year ? year + ' models' : split ? 'Current and recent' : 'Models') + '</div>' + live.map(row).join('') : '') + (past.length ? '<div class="kick" style="margin:18px 0 6px">' + (year ? '' : 'Earlier models') + '</div>' + past.map(row).join('') : '') + (!LL.length ? '<div class="empty sm"><b>No models match</b></div>' : '');
      };
      api.body.innerHTML = '<div class="' + W + '"><div class="mkhead">' + D.ui.logo(m.id, m.name) + '<div class="grow"><h2 class="addh" style="margin:0">' + esc(m.name) + '</h2><div class="kick" style="margin-top:3px">' + (year ? year + ' · ' : '') + m.nFam + (m.nFam === 1 ? ' model family · ' : ' model families · ') + m.y0 + '–' + m.y1 + '</div></div><button class="ibtn sm fav' + (fav ? ' on' : '') + '" id="mFav" aria-label="Favorite manufacturer">' + D.ic('star') + '</button></div><div class="search" style="margin-bottom:6px"><span>' + D.ic('search') + '</span><input class="inp" id="mQ" placeholder="Find a ' + esc(m.name) + ' model" autocomplete="off"></div><div id="mL">' + draw() + '</div><p style="text-align:center;margin:18px 0 30px"><button class="lnk" id="mMan">Model not listed?</button></p><div id="mVp"></div></div>';
      const bind = () => api.body.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { const f = I.famById[b.dataset.f]; if (year) chooseConfig(f.id, year, {}); else pickYear(f, f.years); });
      bind();
      api.body.querySelector('#mQ').oninput = e => { q = e.target.value; api.body.querySelector('#mL').innerHTML = draw(); bind(); };
      api.body.querySelector('#mFav').onclick = e => { const i = F.indexOf(m.id); if (i >= 0) F.splice(i, 1); else F.unshift(m.id); D.save(); e.currentTarget.classList.toggle('on'); };
      api.body.querySelector('#mMan').onclick = () => vpicPage(m.name, year);
    } });
  }
  function browse() {
    let mode = 'make', q = '';
    D.ui.push({ title: 'All manufacturers', render: async api => {
      const I = await D.vds.index();
      const draw = () => {
        let h = '<div class="' + W + '"><div class="seg" id="bM" style="margin:6px 0 12px"><button data-m="make" class="' + (mode === 'make' ? 'on' : '') + '">A–Z</button><button data-m="year" class="' + (mode === 'year' ? 'on' : '') + '">By year</button></div>';
        if (mode === 'make') {
          h += '<div class="search" style="margin-bottom:10px"><span>' + D.ic('search') + '</span><input class="inp" id="bQ" placeholder="Search manufacturers" value="' + esc(q) + '" autocomplete="off"></div><div id="bL"></div>';
          h += '<button class="cantfind" id="bVp" style="margin-bottom:30px"><b>Not listed?</b><span>Search all manufacturers known to NHTSA</span></button>';
        } else {
          h += '<div class="ygrid">'; for (let y = NOW_Y + 1; y >= 1984; y--) { if (I.fams.some(f => f.years.includes(y))) h += '<button data-y="' + y + '">' + y + '</button>'; } h += '</div>';
          h += '<p class="small dim" style="margin:16px 0 6px">Older cars</p><div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:30px"><button class="btn sm ghost" id="bOld">1981–1983 (NHTSA)</button><button class="btn sm ghost" id="bClassic">Before 1981 · enter it yourself</button></div>';
        }
        api.body.innerHTML = h + '</div>';
        api.body.querySelectorAll('#bM [data-m]').forEach(b => b.onclick = () => { mode = b.dataset.m; draw(); });
        if (mode === 'make') {
          const list = () => { const qq = D.vds.norm(q), F = favs(); const L = I.makes.filter(m => !qq || D.vds.norm(m.name).includes(qq)).sort((a, b) => (F.includes(b.id) - F.includes(a.id)) || a.name.localeCompare(b.name)); api.body.querySelector('#bL').innerHTML = L.length ? '<div class="list">' + L.map(m => '<button class="li mk" data-mk="' + m.id + '">' + D.ui.logo(m.id, m.name) + '<div class="grow"><b>' + esc(m.name) + '</b>' + (F.includes(m.id) ? ' <span class="favdot">' + D.ic('star') + '</span>' : '') + '<div class="tiny dim">' + m.nFam + (m.nFam === 1 ? ' family · ' : ' families · ') + m.y0 + '–' + m.y1 + '</div></div>' + D.ic('chev', 'chev') + '</button>').join('') + '</div>' : '<div class="empty sm"><b>No manufacturer matches</b><span>Try “Not listed?” below.</span></div>'; api.body.querySelectorAll('[data-mk]').forEach(b => b.onclick = () => makePage(b.dataset.mk)); };
          list(); api.body.querySelector('#bQ').oninput = e => { q = e.target.value; list(); };
          api.body.querySelector('#bVp').onclick = () => vpicMakesPage(q);
        } else {
          api.body.querySelectorAll('[data-y]').forEach(b => b.onclick = () => yearMakes(+b.dataset.y));
          api.body.querySelector('#bOld').onclick = () => vpicMakesPage('', true);
          api.body.querySelector('#bClassic').onclick = () => manual({});
        }
      };
      draw();
    } });
  }
  async function yearMakes(year) {
    const I = await D.vds.index();
    const L = I.makes.filter(m => m.fams.some(f => f.years.includes(year)));
    let q = '';
    D.ui.push({ title: String(year), render: api => {
      const draw = () => { const qq = D.vds.norm(q), F = favs(); const LL = L.filter(m => !qq || D.vds.norm(m.name).includes(qq)).sort((a, b) => (F.includes(b.id) - F.includes(a.id)) || a.name.localeCompare(b.name)); return '<div class="list">' + LL.map(m => '<button class="li mk" data-mk="' + m.id + '"><div class="grow"><b>' + esc(m.name) + '</b><div class="tiny dim">' + m.fams.filter(f => f.years.includes(year)).length + ' models in ' + year + '</div></div>' + D.ic('chev', 'chev') + '</button>').join('') + '</div>'; };
      api.body.innerHTML = '<div class="' + W + '"><h2 class="addh" style="margin-top:6px">' + year + '</h2><div class="search" style="margin-bottom:10px"><span>' + D.ic('search') + '</span><input class="inp" id="yQ" placeholder="Find a manufacturer" autocomplete="off"></div><div id="yL">' + draw() + '</div><button class="cantfind" id="yVp" style="margin-bottom:30px"><b>Manufacturer not listed?</b><span>Search NHTSA\'s list for ' + year + '</span></button></div>';
      const bind = () => api.body.querySelectorAll('[data-mk]').forEach(b => b.onclick = () => makePage(b.dataset.mk, year));
      bind(); api.body.querySelector('#yQ').oninput = e => { q = e.target.value; api.body.querySelector('#yL').innerHTML = draw(); bind(); };
      api.body.querySelector('#yVp').onclick = () => vpicMakesPage('', false, year);
    } });
  }
  /* NHTSA-only paths: makes/models the EPA catalog doesn't have (pre-1984, heavy trucks, low-volume makers) */
  function vpicMakesPage(q0, old, year0) {
    let q = q0 || '', year = year0 || (old ? 1983 : null), L = null, err = null;
    D.ui.push({ title: 'All manufacturers', render: api => {
      const draw = () => {
        let h = '<div class="' + W + '"><p class="small dim" style="margin:6px 0 10px">Every car, SUV and truck manufacturer registered with NHTSA. Model lists come live from NHTSA vPIC; detailed specifications aren\'t available for these, so you\'ll add the engine and transmission yourself.</p>';
        if (old) h += '<div class="seg" id="vY" style="margin-bottom:10px">' + [1983, 1982, 1981].map(y => '<button data-y="' + y + '" class="' + (year === y ? 'on' : '') + '">' + y + '</button>').join('') + '</div>';
        h += '<div class="search" style="margin-bottom:10px"><span>' + D.ic('search') + '</span><input class="inp" id="vQ" placeholder="Type at least 2 letters" value="' + esc(q) + '" autocomplete="off"></div><div id="vL">' + (err ? '<div class="note warn">' + D.ic('warn') + '<span>' + esc(err) + '</span></div>' : !L ? skel(4) : '') + '</div></div>';
        api.body.innerHTML = h;
        const list = () => { if (!L) return; const qq = D.vds.norm(q); const LL = qq.length < 2 ? [] : L.filter(m => D.vds.norm(m.name).includes(qq)).slice(0, 60); api.body.querySelector('#vL').innerHTML = qq.length < 2 ? '<p class="tiny dim3">' + L.length + ' manufacturers</p>' : LL.length ? '<div class="list">' + LL.map(m => '<button class="li" data-vm="' + esc(m.name) + '"><div class="grow"><b>' + esc(m.name) + '</b></div>' + D.ic('chev', 'chev') + '</button>').join('') + '</div>' : '<div class="empty sm"><b>No match</b><button class="lnk" id="vMan">Enter it yourself</button></div>'; api.body.querySelectorAll('[data-vm]').forEach(b => b.onclick = () => vpicPage(b.dataset.vm, year)); const vm = api.body.querySelector('#vMan'); if (vm) vm.onclick = () => manual({ make: q }); };
        list(); api.body.querySelector('#vQ').oninput = e => { q = e.target.value; list(); };
        api.body.querySelectorAll('#vY [data-y]').forEach(b => b.onclick = () => { year = +b.dataset.y; draw(); });
      };
      draw();
      if (!L) D.vds.vpicMakes().then(x => { L = x.sort((a, b) => a.name.localeCompare(b.name)); if (!L.length) err = 'NHTSA\'s list couldn\'t be loaded right now.'; if (api.body.isConnected) draw(); }).catch(e => { err = 'NHTSA couldn\'t be reached (' + e.message + ').'; draw(); });
    } });
  }
  function vpicPage(make, year) {
    let L = null, err = null, q = '', y = year || null;
    D.ui.push({ title: make, render: api => {
      const draw = () => {
        let h = '<div class="' + W + '"><h2 class="addh" style="margin-top:6px">' + esc(make) + '</h2><div class="field"><label>Model year</label><input class="inp" id="vpY" inputmode="numeric" maxlength="4" value="' + (y || '') + '" placeholder="e.g. 1982"></div>';
        h += '<div class="search" style="margin-bottom:10px"><span>' + D.ic('search') + '</span><input class="inp" id="vpQ" placeholder="Filter models" value="' + esc(q) + '" autocomplete="off"></div><div id="vpL">' + (err ? '<div class="note warn">' + D.ic('warn') + '<span>' + esc(err) + '</span></div>' : !L ? (y ? skel(4) : '<p class="small dim">Enter the model year to load NHTSA\'s model list.</p>') : '') + '</div>';
        h += '<button class="cantfind" id="vpMan" style="margin-bottom:30px"><b>Model not listed?</b><span>Enter it yourself</span></button></div>';
        api.body.innerHTML = h;
        const list = () => { if (!L) return; const qq = D.vds.norm(q); const LL = L.filter(m => !qq || D.vds.norm(m.name).includes(qq)); api.body.querySelector('#vpL').innerHTML = LL.length ? '<div class="list">' + LL.map(m => '<button class="li" data-vmod="' + esc(m.name) + '"><div class="grow"><b>' + esc(m.name) + '</b></div>' + D.ic('chev', 'chev') + '</button>').join('') + '</div><p class="tiny dim3">Source: NHTSA vPIC</p>' : '<div class="empty sm"><b>NHTSA lists no ' + esc(make) + ' models for ' + y + '</b></div>'; api.body.querySelectorAll('[data-vmod]').forEach(b => b.onclick = () => manual({ make, model: b.dataset.vmod, year: y, src: 'vpic' })); };
        list();
        api.body.querySelector('#vpQ').oninput = e => { q = e.target.value; list(); };
        api.body.querySelector('#vpY').onchange = e => { const v = +e.target.value; if (v > 1900 && v <= NOW_Y + 1) { y = v; L = null; err = null; draw(); fetchL(); } };
        api.body.querySelector('#vpMan').onclick = () => manual({ make, year: y });
      };
      const fetchL = () => { if (!y) return; D.vds.vpicModels(make, y).then(x => { L = x; if (api.body.isConnected) draw(); }).catch(e => { err = 'NHTSA couldn\'t be reached (' + e.message + ').'; draw(); }); };
      draw(); fetchL();
    } });
  }

  /* ---------- VIN ---------- */
  function vinChecks(v) {
    const len = v.length === 17, fmt = /^[A-HJ-NPR-Z0-9]*$/.test(v) && !/[IOQ]/.test(v), cd = len && fmt ? D.verify.checkDigit(v) : null;
    const chip = (ok, t) => '<span class="vck ' + (ok === true ? 'ok' : ok === false ? 'bad' : '') + '">' + D.ic(ok === true ? 'check' : ok === false ? 'x' : 'info') + t + '</span>';
    return chip(len ? true : v.length ? null : null, v.length + '/17') + chip(fmt ? (v.length ? true : null) : false, fmt ? 'No I, O or Q' : 'Contains I, O or Q') + (cd ? chip(cd.ok, cd.ok === true ? 'Check digit valid' : cd.ok === false ? 'Check digit fails' : 'Check digit n/a (' + (cd.region || 'outside North America') + ')') : '');
  }
  function vinFlow(prefill) {
    const s = D.sheet({ title: 'Your VIN', html: '<div class="vinhero"><div class="vbig">' + D.verify.seal({ full: true }) + '</div></div>' +
      '<div class="vinbox"><input class="inp" id="vaV" maxlength="17" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="17 characters" inputmode="text" value="' + esc(prefill || '') + '"><div class="vinacts"><button class="btn sm ghost" id="vaScan">' + D.ic('camera') + 'Scan</button><button class="btn sm ghost" id="vaPaste">Paste</button></div></div>' +
      '<div class="vcks" id="vaC"></div><div id="vaR"></div><button class="btn block" id="vaGo" style="margin-top:10px">' + D.ic('search') + 'Look up my car</button>' +
      '<p class="tiny dim3" style="margin:12px 2px 0;text-align:center">Driver-side door jamb, base of the windshield, or your registration card. Private: never shown to anyone.</p>' });
    const $ = q => s.body.querySelector(q), inp = $('#vaV');
    const upd = () => { const p = inp.selectionStart; inp.value = inp.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 17); try { inp.setSelectionRange(p, p); } catch (e) { } $('#vaC').innerHTML = vinChecks(inp.value); };
    inp.oninput = upd; upd();
    $('#vaPaste').onclick = async () => { try { const t = await navigator.clipboard.readText(); const v = D.vinscan.extract(t) || t.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 17); inp.value = v; upd(); } catch (e) { inp.focus(); D.toast('Press and hold the box, then Paste', 'info'); } };
    $('#vaScan').onclick = () => D.vinscan.open(vin => { if (vin) { inp.value = vin; upd(); go(); } else setTimeout(() => inp.focus(), 250); });
    const go = async () => {
      const vin = inp.value, out = $('#vaR'), btn = $('#vaGo');
      if (!D.verify.validFormat(vin)) { out.innerHTML = '<p class="small" style="color:var(--amber);margin:8px 0 0">That isn\'t a valid VIN yet: 17 characters, and VINs never use I, O or Q.</p>'; return; }
      const cd = D.verify.checkDigit(vin);
      if (cd.ok === false) { out.innerHTML = '<p class="small" style="color:var(--amber);margin:8px 0 0">The check digit (9th character) doesn\'t compute, so one of the characters is probably mistyped. Common mix-ups: 8 and B, 5 and S, 0 and D, 2 and Z.</p>'; return; }
      btn.disabled = true; btn.innerHTML = '<span class="spin"></span>Looking up…'; out.innerHTML = '';
      let d;
      try { d = await D.verify.decode(vin); } catch (e) { btn.disabled = false; btn.innerHTML = D.ic('search') + 'Try again'; out.innerHTML = '<p class="small" style="color:var(--amber);margin:8px 0 0">' + esc(e.message) + '</p>'; return; }
      btn.disabled = false; btn.innerHTML = D.ic('search') + 'Look up my car';
      if (!d.ok || !d.make || !d.year) { out.innerHTML = '<p class="small" style="color:var(--amber);margin:8px 0 0">NHTSA couldn\'t identify this VIN' + (d.note ? ' (' + esc(d.note) + ')' : '') + '. Vehicles built for markets outside the US often don\'t decode. You can still add your car by searching, and add the VIN later.</p>'; return; }
      s.close(); fromVin(vin, d);
    };
    $('#vaGo').onclick = go; inp.onkeydown = e => { if (e.key === 'Enter') go(); };
    if (!prefill) setTimeout(() => inp.focus(), 320);
  }
  function vinCompatible(c, d) {
    if (d.disp && c.d && Math.abs(d.disp - c.d) >= 0.16) return false;
    if (d.cyl && c.c && d.cyl !== c.c) return false;
    const ev = /electric/i.test(d.fuel || '') && !/gasoline/i.test(d.fuel || ''); if (d.fuel && ev !== (/electric/i.test(c.f || '') || c.a === 'EV')) return false;
    const dv = s => /4x4|4wd|four|awd|all/i.test(s || '') ? '4' : /rwd|rear/i.test(s || '') ? 'R' : /fwd|front/i.test(s || '') ? 'F' : null;
    const a = dv(d.drive), b = dv(c.dr); if (a && b && a !== b) return false;
    if (d.trans && c.t) { const dm = /manual/i.test(d.trans) && !/automated/i.test(d.trans), cm = /manual/i.test(c.t) && !/AM/.test(c.t); if (/manual|automatic|cvt|dual/i.test(d.trans) && dm !== cm) return false; }
    if (d.turbo && c.d && !/T/.test(c.asp || '')) return false;
    return true;
  }
  async function fromVin(vin, d) {
    const I = await D.vds.index(), ms = D.vds.slug(d.make).replace(/^mercedes-amg$/, 'mercedes-benz');
    const mk = I.makeById[ms] || I.makes.find(m => D.vds.compact(m.name) === D.vds.compact(d.make));
    const dm = D.vds.compact(d.model || '');
    let fams = mk ? mk.fams.filter(f => f.years.includes(d.year) && (D.vds.compact(f.name) === dm || f.models.some(m => D.vds.compact(m).startsWith(dm)) || dm.startsWith(D.vds.compact(f.name)))) : [];
    if (fams.length > 1) { const ex = fams.filter(f => D.vds.compact(f.name) === dm); if (ex.length) fams = ex; }
    if (fams.length === 1) {
      const f = fams[0], L = await D.vds.configs(f.id, d.year).catch(() => []);
      const compat = L.filter(c => vinCompatible(c, d));
      const G = await D.vds.genFor(f.id, d.year).catch(() => ({ hit: [] }));
      if (compat.length === 1 && (G.hit || []).length <= 1) return confirmCar({ src: 'vin', make: f.make, makeId: f.makeId, famId: f.id, famName: f.name, model: compat[0].m, year: d.year, cfg: compat[0], siblings: L, gen: G.hit && G.hit[0] ? genSnap(G.hit[0], G.all) : null, genPick: 'auto', vin, dec: d });
      return chooseConfig(f.id, d.year, { vin: { vin, dec: d, compat: compat.map(c => c.k) } });
    }
    // not in the EPA catalog: build the car from the VIN itself
    const tc = s => s ? s.toLowerCase().replace(/\b([a-z])/g, m => m.toUpperCase()).replace(/\b(Bmw|Gmc|Mini|Amg|Srt|Gt|Rs|Ss)\b/g, m => m.toUpperCase()) : s;
    confirmCar({ src: 'vin', make: tc(d.make), makeId: ms, famId: null, famName: d.model, model: d.model, year: d.year, cfg: null, vin, dec: d });
  }

  /* ---------- confirmation ---------- */
  function makeCar(sel) {
    const c = { id: 'car-' + D.uid(), vid: null, year: sel.year, nick: '', color: '', colorHex: null, photos: [], odo: null, trackedMi: 0, purchase: {}, plate: '', vin: sel.vin || '', fuel: '', modStatus: 'stock', builds: [{ id: 'b-' + D.uid(), name: 'Stock', date: null, notes: 'Factory configuration.' }], mods: [], maint: [], dyno: [], spec: sel.spec || null, added: Date.now() };
    const cf = sel.cfg ? Object.assign({}, sel.cfg) : null; if (cf) { delete cf.famId; delete cf.year; delete cf.make; }
    c.cfg = { src: sel.src, at: new Date().toISOString(), make: sel.make, makeId: sel.makeId || D.vds.slug(sel.make), famId: sel.famId || null, famName: sel.famName || sel.model, model: sel.model, year: sel.year, c: cf, gen: sel.gen || null, trim: '', trimSrc: null };
    if (sel.gen) c.cfg.gen.pick = sel.genPick || 'auto';
    if (sel.dec) { const d = sel.dec; c.cfg.vin = { hp: d.hp, body: d.body, trim: d.trim, series: d.series, engine: d.engine, drive: d.drive, fuel: d.fuel, trans: d.trans, plant: d.plant }; if (d.trim) { c.cfg.trim = d.trim; c.cfg.trimSrc = 'vin'; } }
    const refs = sel.cfg ? D.vds.referenceFor(sel.make, sel.famName, sel.year, sel.cfg, sel.siblings, c.cfg.trim) : [];
    if (sel.vid) c.vid = sel.vid; else if (refs.length === 1) c.vid = refs[0].id;
    if (sel.vid && !c.cfg.trim) { const r = D.vById(sel.vid); if (r && r.trim && r.trim !== 'Base') { c.cfg.trim = r.trim; c.cfg.trimSrc = 'ref'; } }
    c.fuel = sel.cfg ? (D.vds.fuelOf(sel.cfg) || '') : (sel.spec && sel.spec.fuel) || '';
    return c;
  }
  function confirmCar(sel) {
    const c = makeCar(sel); D.add._draft = c;
    if (sel.vin && sel.dec) { const m = D.verify.compare(c, sel.dec); c.vinv = { vin: sel.vin, dec: sel.dec, cmp: m, match: m.result, t: Date.now(), local: true }; }
    D.ui.push({ title: 'Confirm', render: api => {
      const f = D.st.factory(c), cf = c.cfg, d = sel.dec, us = (c.spec && c.spec.srcs) || {};
      const vinOK = k => d && c.vinv && c.vinv.cmp && c.vinv.cmp[k] === true;
      const R = [];
      R.push(['Manufacturer', f.make, vinOK('make')]); R.push(['Model', cf.model || f.model, vinOK('model')]); R.push(['Year', c.year, vinOK('year')]);
      if (cf.gen) R.push(['Generation', cf.gen.label + ' · ' + yrsTxt(cf.gen) + (cf.gen.pick === 'user' ? ' (your choice)' : ''), false]);
      R.push(['Engine', f.engine, vinOK('engine'), us.engine]); R.push(['Transmission', f.trans, false, us.trans]); R.push(['Drivetrain', f.drive, vinOK('drive')]);
      if (cf.c && cf.c.mpg) R.push(['Fuel economy', cf.c.mpg[0] + ' city / ' + cf.c.mpg[1] + ' hwy ' + (cf.c.mpge ? 'MPGe' : 'mpg'), false]);
      if (cf.c && cf.c.evr) R.push(['Electric range', cf.c.evr + ' mi (EPA)', false]);
      const ref = c.vid && D.vById(c.vid);
      if (ref && (c.year >= ref.yrs[0] && c.year <= ref.yrs[1])) { if (ref.hp) R.push(['Power', ref.hp + ' hp (maker\'s figure)', false]); if (ref.z60c) R.push(['0–60 mph', ref.z60c + ' s (maker\'s claim)', false]); }
      const srcTxt = cf.src === 'vin' ? 'Identified by VIN' : cf.src === 'epa' ? 'From the EPA catalog' : cf.src === 'ref' ? 'From the DRIVE spec sheet' : cf.famId ? 'Chosen by you' : 'Entered by you';
      let h = '<div class="cfhero" style="margin:0" id="dHero">' + D.ui.carImg({ car: c, credit: true, eager: true }) + '</div><div class="' + W + '">' + steps(3);
      const line = [f.engine, f.drive, cf.c && cf.c.mpg ? cf.c.mpg[2] + ' mpg combined' : cf.c && cf.c.evr ? cf.c.evr + ' mi range' : ''].filter(Boolean).join(' · ');
      h += '<h2 class="addh" style="margin:0 0 4px">' + esc(D.st.carName(c)) + '</h2>' + (line ? '<p class="dim" style="margin:0 0 6px">' + esc(line) + '</p>' : '');
      if (c.vinv) h += '<div style="margin:6px 0 10px">' + (c.vinv.match === 'match' ? D.verify.badge(1) + ' <span class="small dim">checked on this iPhone</span>' : '<div class="note warn">' + D.ic('warn') + '<span>' + (c.vinv.cmp.issues.length ? 'The VIN doesn\'t agree with this version: ' + esc(c.vinv.cmp.issues.join('; ')) + '. No VIN badge until that\'s resolved.' : 'The VIN couldn\'t be fully matched to this version, so no badge yet.') + '</span></div>') + '</div>';
      h += '<div style="height:10px"></div>';
      // everything else is one tap away, not in the way
      const GF = cf.gen ? genFacts(cf.gen).filter(r => r[0] !== 'Years') : [];
      h += '<details class="more" id="dSpec"><summary><span class="grow"><b>Specs</b><small>' + esc(srcTxt) + (us.engine === 'wiki' || us.trans === 'wiki' || GF.length ? ' · some details from Wikipedia' : '') + '</small></span>' + D.ic('chev', 'chev') + '</summary><div class="morein">' +
        '<div class="list cfl">' + R.filter(r => r[1] != null && r[1] !== '').map(r => '<div class="li"><div class="grow dim">' + r[0] + '</div><div class="v">' + esc(String(r[1])) + (r[2] ? ' <span class="vtag">VIN</span>' : '') + '</div></div>').join('') + '</div>' +
        (GF.length ? '<div class="addsec">' + esc(D.genName(cf.gen.label)) + '</div><div class="list facts">' + GF.map(r => '<div class="li"><div class="dim">' + r[0] + '</div><div class="v">' + esc(r[1]) + '</div></div>').join('') + '</div>' : '') + '</div></details>';
      h += '<details class="more" id="dMore"><summary><span class="grow"><b>Personalize</b><small>Photo, trim, color, mileage, plate, VIN</small></span>' + D.ic('chev', 'chev') + '</summary><div class="morein"><button class="btn ghost block" id="dPh" style="margin-bottom:14px">' + D.ic('camera') + 'Add a photo of your car</button>' +
        '<div class="field"><label>Trim' + (cf.trimSrc === 'vin' ? ' · from your VIN' : '') + '</label><input class="inp" id="cTrim" value="' + esc(cf.trim || '') + '" placeholder="e.g. Premium Plus, Si, Lariat"' + (cf.trimSrc === 'vin' ? ' readonly' : '') + '></div>' + D.garage._form.detailsForm(c, false) + '</div></details>';
      h += '<div style="height:96px"></div><div class="addbar"><button class="btn block" id="dGo">' + D.ic('plus') + 'Add to garage</button></div></div>';
      api.body.innerHTML = h;
      const $ = q => api.body.querySelector(q);
      D.garage._form.bindDetails(api.body, c);
      if (c.vin) { const vi = $('#dVin'); if (vi) { vi.value = c.vin; vi.dispatchEvent(new Event('input')); } }
      $('#dPh').onclick = () => D.ui.pickImage(1600, u => { c.photos = [u]; c.hero = 0; $('#dHero').innerHTML = D.ui.carImg({ car: c, credit: true, eager: true }); $('#dPh').innerHTML = D.ic('check') + 'Photo added · tap to change'; });
      $('#dGo').onclick = () => {
        const tr = $('#cTrim').value.trim(); if (cf.trimSrc !== 'vin') { cf.trim = tr; cf.trimSrc = tr ? 'user' : null; }
        if (!c.vid && cf.c && tr) { const refs = D.vds.referenceFor(c.cfg.make, c.cfg.famName, c.year, Object.assign({}, cf.c), sel.siblings, tr); if (refs.length === 1) c.vid = refs[0].id; }
        D.garage._form.readDetails(api.body, c);
        if (c.vin && c.vinv && c.vinv.vin !== c.vin) delete c.vinv;
        if (c.modStatus !== 'stock' && c.builds.length === 1) c.builds.push({ id: 'b-' + D.uid(), name: 'Current', date: new Date().toISOString().slice(0, 10), notes: 'Modified before joining DRIVE. Log mods to complete the build sheet.' });
        c.builds[0].date = c.purchase.date || null;
        delete D.add._draft;
        D.S.cars.push(c); if (!D.S.active || D.S.cars.length === 1) D.S.active = c.id;
        if (D.save(true) === false) { D.S.cars.pop(); D.toast('Storage is full. Try without a photo.', 'warn'); return; }
        if (sel.manual && (cf.src === 'user' || cf.src === 'vpic')) D.vds.submit('missing', { make: c.cfg.make, model: c.cfg.model, year: c.year, trim: cf.trim || null, engine: (c.spec || {}).engine || null, trans: (c.spec || {}).trans || null, drive: (c.spec || {}).drive || null, src: cf.src });
        D.ach.check(); D.ui.popAll(); if (D.onCarAdded) D.onCarAdded(c); D.go('garage'); D.drive.refresh();
        const lv = D.verify.level(c);
        D.toast(esc(D.st.carName(c, true)) + ' added' + (lv ? ' · VIN Verified' : ''), lv ? 'vcheck' : 'check');
        if (!c.vinv && c.vin) setTimeout(() => D.verify.autoCheck(c), 1200);
        if (D.net.on()) D.net.syncProfile().catch(() => { });
      };
    } });
  }

  /* ---------- can't find it ---------- */
  function manual(p) {
    p = p || {};
    D.ui.push({ title: 'Enter your car', render: api => {
      const F1 = [['mk', 'Manufacturer', p.make || '', 'e.g. Toyota'], ['md', 'Model', p.model || '', 'e.g. Supra'], ['yr', 'Year', p.year || '', 'e.g. 1994']];
      const F2 = [['tr', 'Trim', '', 'e.g. Turbo'], ['en', 'Engine', '', 'e.g. 3.0L twin-turbo I6'], ['hp', 'Power, hp (as published)', '', ''], ['tq', 'Torque, lb-ft', '', '']];
      const fld = ([k, l, v, ph]) => '<div class="field"><label>' + l + '</label><input class="inp" id="n_' + k + '" value="' + esc(v) + '" placeholder="' + esc(ph) + '"' + (['yr', 'hp', 'tq'].includes(k) ? ' inputmode="numeric"' : '') + '></div>';
      api.body.innerHTML = '<div class="' + W + '">' + steps(2) + '<h2 class="addh">Enter your car</h2>' + (p.src === 'vpic' ? '' : '<p class="tiny dim3" style="margin:-6px 2px 16px">Make, model and year (never your VIN) go to a private review queue to grow the catalog.</p>') +
        F1.map(fld).join('') +
        '<details class="more"><summary><span class="grow"><b>Engine and more</b><small>Trim, engine, power, gearbox · optional</small></span>' + D.ic('chev', 'chev') + '</summary><div class="morein">' + F2.map(fld).join('') +
        '<div class="g2"><div class="field"><label>Transmission</label><select class="inp" id="n_trans"><option value="">—</option><option>Manual</option><option>Automatic</option><option>Dual-clutch</option><option>CVT</option><option>Single-speed (EV)</option></select></div><div class="field"><label>Drivetrain</label><select class="inp" id="n_drive"><option value="">—</option><option>FWD</option><option>RWD</option><option>AWD</option><option>4WD</option></select></div></div>' +
        '<div class="g2"><div class="field"><label>Body</label><select class="inp" id="n_body">' + ['sedan', 'hatch', 'coupe', 'wagon', 'suv', 'truck', 'roadster', 'van', 'fastback'].map(b => '<option>' + b + '</option>').join('') + '</select></div><div class="field"><label>Fuel</label><select class="inp" id="n_fuel"><option>Gasoline</option><option>Diesel</option><option>Hybrid</option><option>Plug-in hybrid</option><option>Electric</option></select></div></div></div></details>' +
        '<div style="height:96px"></div><div class="addbar"><button class="btn block" id="nGo">Continue</button></div></div>';
      api.body.querySelector('#nGo').onclick = () => {
        const g = k => api.body.querySelector('#n_' + k).value.trim(); const yr = parseInt(g('yr'), 10);
        if (!g('mk') || !g('md') || !(yr > 1885 && yr <= NOW_Y + 1)) { D.toast('Manufacturer, model and a valid year are needed', 'warn'); return; }
        const spec = { make: g('mk'), model: g('md'), trim: g('tr'), engine: g('en'), hp: parseInt(g('hp'), 10) || null, tq: parseInt(g('tq'), 10) || null, trans: g('trans'), drive: g('drive'), body: g('body'), fuel: g('fuel'), year: yr };
        confirmCar({ manual: true, src: p.dec && D.vds.compact(spec.make) === D.vds.compact(p.dec.make) && +yr === +p.dec.year ? 'vin' : p.src === 'vpic' ? 'vpic' : 'user', make: spec.make, famId: p.famId || null, famName: spec.model, model: spec.model, year: yr, cfg: null, gen: p.gen || null, spec, vin: p.vin, dec: p.dec });
      };
    } });
  }

  D.add = { open, vinFlow, chooseConfig, pickYear, makePage, browse, manual, confirmCar, makeCar, catImg, photoHTML, genSnap, startHydration, fromVin, vinCompatible };
})(window.D);
