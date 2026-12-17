/* DRIVE — VehicleDataService: one place for every vehicle-data request.
 *
 * Providers (in order of trust for each kind of data):
 *   catalog   EPA / DOE fuel economy dataset, pre-built into data/catalog (makes, families, years and every
 *             configuration: engine, transmission, drive, fuel, class, MPG, EV range, charge time). Static
 *             files on our own site: fast, offline-capable, no CORS issues.
 *   vpic      NHTSA vPIC live API (CORS-enabled): makes, models per make & year (fills years/makes the EPA
 *             data doesn't cover, e.g. pre-1984 cars and heavy pickups), VIN decoding.
 *   wiki      Wikipedia generation sections (codes, years, engines, dimensions, weight) and the
 *             generation's own Commons photo with licence + author. Pre-built for popular families
 *             (data/catalog/gen.json); fetched and parsed on the device for others.
 *   reference DRIVE reference sheet (js/vehicles.js) for performance figures on specific configurations.
 *   carapi / autodev  Optional commercial adapters. Disabled until a server-side proxy is configured;
 *             API keys never live in this file or anywhere in the browser.
 *
 * Caching: memory → device (IndexedDB) → shared DRIVE server cache (when connected) → provider.
 * In-flight requests are de-duplicated; vPIC/Wikipedia calls are rate-limited; stale entries are served
 * immediately and refreshed in the background; failures are counted and never turned into fake data. */
(function (D) {
  'use strict';
  const VER = 3, BASE = 'data/catalog/';
  const NOW_Y = new Date().getFullYear();
  const st = { mem: 0, device: 0, server: 0, net: 0, stale: 0, miss: 0, prov: {} };
  const prov = n => st.prov[n] = st.prov[n] || { ok: 0, fail: 0, last: null, err: null };
  const mem = new Map(), inflight = new Map();

  /* ---------- device cache (IndexedDB, falls back to memory only) ---------- */
  let dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(res => {
      try {
        const r = indexedDB.open('drive-vds', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => res(r.result); r.onerror = () => res(null);
      } catch (e) { res(null); }
    });
    return dbp;
  }
  async function idbGet(k) { const d = await db(); if (!d) return null; return new Promise(res => { try { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); } catch (e) { res(null); } }); }
  async function idbSet(k, v) { const d = await db(); if (!d) return; try { d.transaction('kv', 'readwrite').objectStore('kv').put(v, k); } catch (e) { } }
  async function idbKeys() { const d = await db(); if (!d) return []; return new Promise(res => { try { const q = d.transaction('kv').objectStore('kv').getAllKeys(); q.onsuccess = () => res(q.result || []); q.onerror = () => res([]); } catch (e) { res([]); } }); }
  async function idbClear() { const d = await db(); if (!d) return; try { d.transaction('kv', 'readwrite').objectStore('kv').clear(); } catch (e) { } }

  /* cached(key, fetcher, {ttl days, shared}) — layered lookup */
  async function cached(key, fetcher, o) {
    o = o || {}; const ttl = (o.ttl == null ? 30 : o.ttl) * 864e5, k = VER + ':' + key;
    const m = mem.get(k); if (m && Date.now() - m.t < ttl) { st.mem++; return m.v; }
    if (inflight.has(k)) return inflight.get(k);
    const p = (async () => {
      const d = await idbGet(k);
      if (d && Date.now() - d.t < ttl) { st.device++; mem.set(k, d); return d.v; }
      if (d && d.v != null && navigator.onLine === false) { st.stale++; mem.set(k, d); return d.v; }
      if (d && d.v != null && o.swr !== false) { st.stale++; mem.set(k, d); refresh(k, key, fetcher, o); return d.v; }
      if (o.shared && D.net && D.net.on()) { try { const s0 = await D.net.rpc('catalog_get', { pkey: key }), s = Array.isArray(s0) ? s0[0] : s0; if (s && s.data) { st.server++; const e = { v: s.data, t: Date.now() }; mem.set(k, e); idbSet(k, e); return s.data; } } catch (e) { } }
      st.miss++;
      const v = await fetcher(); const e = { v, t: Date.now() }; mem.set(k, e); if (v != null) idbSet(k, e);
      return v;
    })();
    inflight.set(k, p); p.finally(() => inflight.delete(k)).catch(() => { });
    return p;
  }
  function refresh(k, key, fetcher, o) { if (inflight.has(k + '#r')) return; const p = fetcher().then(v => { if (v != null) { const e = { v, t: Date.now() }; mem.set(k, e); idbSet(k, e); } }).catch(() => { }); inflight.set(k + '#r', p); p.finally(() => inflight.delete(k + '#r')); }

  /* ---------- rate-limited fetch ---------- */
  const lanes = {};
  function lane(name, perSec) { return lanes[name] = lanes[name] || { q: Promise.resolve(), gap: 1000 / perSec, last: 0 }; }
  async function rfetch(name, url, opt, perSec) {
    const L = lane(name, perSec || 4);
    const run = async () => {
      const w = L.last + L.gap - Date.now(); if (w > 0) await new Promise(r => setTimeout(r, w)); L.last = Date.now();
      const P = prov(name);
      try {
        const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null; const to = setTimeout(() => ctl && ctl.abort(), 15000);
        const r = await fetch(url, Object.assign({ signal: ctl && ctl.signal }, opt || {})); clearTimeout(to);
        if (!r.ok) { P.fail++; P.err = 'HTTP ' + r.status; P.last = Date.now(); const e = new Error(name + ' returned ' + r.status); e.status = r.status; throw e; }
        P.ok++; P.last = Date.now(); return r;
      } catch (e) { if (!e.status) { P.fail++; P.err = e.name === 'AbortError' ? 'timeout' : 'network'; P.last = Date.now(); } throw e; }
    };
    const p = L.q.then(run, run); L.q = p.catch(() => { }); return p;
  }

  /* ---------- catalog (EPA, static) ---------- */
  let IDX = null, idxP = null, GEN = null, genP = null;
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9.]+/g, ' ').trim();
  const compact = s => norm(s).replace(/[ .]/g, '');
  const slug = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  function yrsOf(s) { const out = []; String(s || '').split(',').forEach(r => { if (!r) return; const [a, b] = r.split('-').map(Number); for (let y = a; y <= (b || a); y++) out.push(y); }); return out; }
  async function index() {
    if (IDX) return IDX;
    if (!idxP) idxP = (async () => {
      try {
        const v = await cached('catalog:index', async () => { const r = await rfetch('catalog', BASE + 'index.json', { cache: 'no-cache' }, 20); return r.json(); }, { ttl: 7 });
        IDX = prep(v);
      } catch (e) { IDX = prep(null); IDX.error = 'The vehicle catalog couldn\'t be loaded (' + (e.message || 'offline') + ').'; }
      return IDX;
    })();
    return idxP;
  }
  function prep(v) {
    const I = { raw: v, makes: [], fams: [], famById: {}, makeById: {}, v: v && v.v, counts: v && v.counts || {} };
    if (!v) { addRef(I); return I; }
    v.makes.forEach(m => { const o = { id: m[0], name: m[1], nFam: m[2], y0: m[3], y1: m[4], n: m[5], fams: [] }; I.makes.push(o); I.makeById[o.id] = o; });
    v.fams.forEach(f => { const mk = I.makes[f[1]]; const o = { id: f[0], make: mk.name, makeId: mk.id, name: f[2], yrsS: f[3], n: f[4], cls: f[5], models: f[6] ? f[6].split('|') : [] }; o.years = yrsOf(o.yrsS); o.y0 = o.years[0]; o.y1 = o.years[o.years.length - 1]; I.fams.push(o); I.famById[o.id] = o; mk.fams.push(o); });
    addRef(I);
    return I;
  }
  // DRIVE's own reference sheets (js/vehicles.js) stay findable: each joins its catalog family, or forms one
  function addRef(I) {
    (D.VEH || []).forEach(r => {
      const mid = slug(r.make === 'Mercedes-AMG' ? 'Mercedes-Benz' : r.make);
      let mk = I.makeById[mid];
      if (!mk) { mk = { id: mid, name: r.make === 'Mercedes-AMG' ? 'Mercedes-Benz' : r.make, nFam: 0, y0: r.yrs[0], y1: r.yrs[1], n: 0, fams: [] }; I.makes.push(mk); I.makeById[mid] = mk; }
      const base = r.model.replace(/^(AMG)\s/, '');
      let f = mk.fams.find(f => compact(f.name) === compact(base)) || mk.fams.filter(f => fuzzyModel(base, f.name)).sort((a, b) => b.name.length - a.name.length)[0];
      if (!f) { f = { id: mid + '/' + slug(base), make: mk.name, makeId: mid, name: base, yrsS: '', n: 0, cls: '', models: [], years: [], ref: true }; I.fams.push(f); I.famById[f.id] = f; mk.fams.push(f); mk.nFam++; }
      f.refs = (f.refs || []).concat(r.id);
      for (let y = r.yrs[0]; y <= r.yrs[1]; y++) if (!f.years.includes(y)) f.years.push(y);
      f.years.sort((a, b) => a - b); f.y0 = f.years[0]; f.y1 = f.years[f.years.length - 1];
      mk.y0 = Math.min(mk.y0, f.y0); mk.y1 = Math.max(mk.y1, f.y1);
    });
    I.makes.sort((a, b) => a.name.localeCompare(b.name));
  }
  // Best guess of a family's body style, for placeholder silhouettes only (never shown as a spec)
  function famLook(famId, gen) {
    const f = IDX && IDX.famById[famId]; if (!f) return { body: (gen && gen.body && gen.body[0]) || '', name: '' };
    const r = (f.refs || []).map(id => D.vById(id)).find(Boolean);
    const sg = !gen && GEN && GEN.byFam && GEN.byFam[famId] ? GEN.byFam[famId].gens.slice().reverse().find(x => x.body && x.body.length) : null;
    const gb = (gen && gen.body && gen.body[0]) || (sg && sg.body[0]);
    return { body: f.cls || (r && r.body) || gb || '', name: f.make + ' ' + f.name };
  }
  // reference sheets for one family and model year
  function refsFor(f, year) { return (f.refs || []).map(id => D.vById(id)).filter(r => r && year >= r.yrs[0] && year <= r.yrs[1]); }
  async function shard(makeId) {
    return cached('catalog:m:' + makeId + ':' + (IDX && IDX.v), async () => { const r = await rfetch('catalog', BASE + 'm/' + makeId + '.json', null, 20); return r.json(); }, { ttl: 60 });
  }
  async function configs(famId, year) {
    const I0 = await index(); const f0 = I0.famById[famId]; if (!f0 || !f0.n) return [];
    const [mk, fs] = famId.split('/'); const s = await shard(mk); const F = s && s.fams[fs];
    if (!F) return [];
    return (F.years[year] || []).map(c => Object.assign({ famId, year, make: s.make }, c));
  }
  async function familyYears(famId) { const I = await index(); const f = I.famById[famId]; return f ? f.years : []; }

  /* ---------- generations (Wikipedia) ---------- */
  // The family name a Wikipedia article stands for: "Ford F-Series" → "F-Series"
  const titleFam = F => String(F.title || '').replace(/ \(.*\)$/, '').replace(new RegExp('^' + String(F.make).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' ', 'i'), '');
  async function genSeed() {
    if (GEN) return GEN;
    if (!genP) genP = (async () => { try { const v = await cached('catalog:gen', async () => { const r = await rfetch('catalog', BASE + 'gen.json', { cache: 'no-cache' }, 20); return r.json(); }, { ttl: 7 }); GEN = v || { fams: {} }; } catch (e) { GEN = { fams: {} }; } await locP; Object.values(GEN.fams).forEach(F => (F.gens || []).forEach(g => { if (g.photo) g.photo = localize(g.photo); })); GEN.byFam = {}; Object.values(GEN.fams).forEach(F => (F.families || []).concat([titleFam(F)]).forEach(n => { GEN.byFam[slug(F.make) + '/' + slug(n)] = F; })); return GEN; })();
    return genP;
  }
  async function wikiArticle(title) {
    return cached('wiki:art:' + title, async () => {
      const r = await rfetch('wiki', 'https://en.wikipedia.org/api/rest_v1/page/html/' + encodeURIComponent(title.replace(/ /g, '_')), null, 1)  // no custom headers: keeps it a simple CORS request (a preflight can't follow Wikipedia's title redirects)
        .catch(e => { if (e.status === 404) return null; throw e; });
      if (!r) return { missing: true };
      const html = await r.text(), doc = new DOMParser().parseFromString(html, 'text/html');
      let gens = D.wikigen.parseGenerations(doc, title);
      if (!gens.length) { const lead = D.wikigen.parseLead(doc); if (lead && (lead.modelYears || lead.production)) gens = [Object.assign({ head: title, article: title, single: true, label: 'Current generation', slug: 'g1', years: lead.modelYears || lead.production, yearsBasis: lead.modelYears ? 'model years' : 'production' }, lead)]; }
      const isCar = /automobile|car|vehicle|truck|suv|coupe|sedan|pickup|roadster|supercar/i.test((doc.querySelector('section[data-mw-section-id="0"]') || doc).textContent.slice(0, 1500));
      return { title, gens: isCar ? gens : [], url: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(title.replace(/ /g, '_')), fetched: new Date().toISOString().slice(0, 10), runtime: true };
    }, { ttl: 90, shared: true });
  }
  async function commonsPhoto(file) {
    return cached('wiki:img:' + file, async () => {
      const u = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=960&titles=' + encodeURIComponent(file);
      const j = await (await rfetch('commons', u, null, 2)).json();
      const pg = Object.values((j.query || {}).pages || {})[0]; const ii = pg && pg.imageinfo && pg.imageinfo[0]; if (!ii) return null;
      const md = ii.extmetadata || {}, val = k => (md[k] && md[k].value || '').replace(/<[^>]+>/g, '').trim();
      const lic = val('LicenseShortName');
      if (!D.wikigen.FREE.test(lic) || /non-?free/i.test(val('NonFree') || '')) return null;
      return { file, page: ii.descriptionurl, license: lic, licenseUrl: val('LicenseUrl'), author: val('Artist').slice(0, 120), t960: ii.thumburl, t500: ii.thumburl && ii.thumburl.replace(/\/960px-/, '/500px-') };
    }, { ttl: 180, shared: true });
  }
  // Generations for a catalog family: build-time seed first, then the family's own Wikipedia article.
  async function gens(famId, opt) {
    const S = await genSeed(); const F = S.byFam[famId];
    if (F) return { src: 'seed', title: F.title, url: F.url, fetched: F.fetched, gens: F.gens };
    if (opt && opt.noFetch) return null;
    const I = await index(), f = I.famById[famId]; if (!f) return null;
    const ov = (D.S.vdsOverrides || {})['gen:' + famId];
    const titles = ov && ov.title ? [ov.title] : [f.make + ' ' + f.name, f.make + ' ' + f.name.replace(/(\d)([A-Za-z])/, '$1 $2')];
    for (const t of titles) {
      try { const a = await wikiArticle(t); if (a && !a.missing && a.gens.length) return { src: 'wikipedia', title: a.title, url: a.url, fetched: a.fetched, gens: a.gens }; } catch (e) { return { error: e.message, gens: [] }; }
    }
    return { src: 'none', gens: [] };
  }
  async function genFor(famId, year) { const G = await gens(famId); if (!G || !G.gens) return { all: G, hit: [] }; return { all: G, hit: D.wikigen.yearToGens(G.gens, year) }; }

  /* ---------- photos ---------- */
  // Order: owner's photo → reference-sheet studio photo (only when its years cover this car)
  // → the generation's own Commons photo (labelled representative) → nothing (illustration).
  // one licensed representative photo per family (tools/catalog/build-photos.js): the fallback when no
  // generation-specific photo is known, so every catalog car has a real image
  let PH = null;
  const famPhotos = () => PH || (PH = Promise.all([rfetch('catalog', BASE + 'photos.json', { cache: 'no-cache' }, 20).then(r => r.json()), locP]).then(([P]) => { Object.keys(P.fams || {}).forEach(k => { P.fams[k] = localize(P.fams[k]); }); return P; }).catch(() => { PH = null; return { fams: {} }; }));
  async function famPhoto(famId, make, model) {
    const P = await famPhotos(), F = P.fams || {};
    let p = famId && F[famId];
    if (!p && make && model) { const k = slug(make === 'Mercedes-AMG' ? 'Mercedes-Benz' : make) + '/'; p = F[k + slug(model)] || F[k + slug(String(model).split(/\s+/)[0])] || null; }
    return p ? Object.assign({ basis: 'family' }, p) : null;
  }
  const famLabel = p => (p.year ? p.year + ' ' : '') + p.title;
  function photoOut(p, extra) { p = localize(p); return Object.assign({ src: p.t960, srcset: p.local ? null : p.t500 + ' 500w, ' + p.t960 + ' 960w' + (p.t1280 ? ', ' + p.t1280 + ' 1280w' : ''), remote: p.remote && p.remote.t960, credit: (p.author ? p.author + ' · ' : '') + p.license, page: p.page, ref: true, rep: true }, extra); }
  // self-hosted, cropped copies of the licensed photos (tools/catalog/fetch-photos.py); remote kept as fallback
  let LOC = null;
  const locP = fetch('data/catalog/photo-local.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : {}).catch(() => ({})).then(m => { LOC = m || {}; return LOC; });
  function localize(p) {
    if (!p || !p.file || p.local || !LOC || !LOC[p.file]) return p;
    const id = LOC[p.file];
    return Object.assign({}, p, { local: true, remote: { t500: p.t500, t960: p.t960 }, t500: 'img/photos/t/' + id + '.webp', t960: 'img/photos/' + id + '.webp', t1280: null });
  }
  async function photo(car) {
    if (car.photos && car.photos.length) return { src: car.photos[car.hero || 0] || car.photos[0], own: true };
    const v = car.vid && D.vById(car.vid);
    if (v && D.PHOTOS && D.PHOTOS[v.id] && (!car.year || (car.year >= v.yrs[0] && car.year <= v.yrs[1]))) return Object.assign({ basis: 'model' }, D.ui.photoFor(null, v.id));
    const cf = car.cfg;
    const fam = async () => { const u = car.spec || {}, p = await famPhoto(cf && cf.famId, (cf && cf.make) || u.make, (cf && (cf.famName || cf.model)) || u.model); return p ? photoOut(p, { basis: 'family', famLabel: famLabel(p) }) : null; };
    if (!cf || !cf.famId) return fam();
    let g = cf.gen;
    if (!g || !g.photo) { const r = await genFor(cf.famId, car.year || cf.year); if (r.hit.length === 1) g = r.hit[0]; else if (g) g = (r.all && r.all.gens || []).find(x => x.slug === g.slug) || g; }
    if (!g) return fam();
    let p = g.photo;
    if (!p && g.image) { try { p = await commonsPhoto(g.image); } catch (e) { p = null; } }
    if (!p) return fam();
    return photoOut(p, { basis: 'generation', genLabel: g.label });
  }

  /* ---------- NHTSA vPIC ---------- */
  const VP = 'https://vpic.nhtsa.dot.gov/api/vehicles/';
  async function vpic(path, ttl) { return cached('vpic:' + path, async () => { const j = await (await rfetch('vpic', VP + path + (path.includes('?') ? '&' : '?') + 'format=json', null, 4)).json(); return j.Results || []; }, { ttl: ttl || 30, shared: true }); }
  const vpicMakes = () => Promise.all(['car', 'multipurpose passenger vehicle (mpv)', 'truck'].map(t => vpic('GetMakesForVehicleType/' + encodeURIComponent(t), 90).catch(() => []))).then(L => { const m = {}; L.flat().forEach(x => { const n = (x.MakeName || '').trim(); if (n) m[n.toUpperCase()] = { id: x.MakeId, name: n }; }); return Object.values(m); });
  const vpicModels = (make, year) => vpic('GetModelsForMakeYear/make/' + encodeURIComponent(make) + (year ? '/modelyear/' + year : '') + '/vehicletype/' + encodeURIComponent('passenger car'), 60).catch(() => []).then(a => vpic('GetModelsForMakeYear/make/' + encodeURIComponent(make) + (year ? '/modelyear/' + year : '') + '/vehicletype/' + encodeURIComponent('multipurpose passenger vehicle (mpv)'), 60).catch(() => []).then(b => vpic('GetModelsForMakeYear/make/' + encodeURIComponent(make) + (year ? '/modelyear/' + year : '') + '/vehicletype/truck', 60).catch(() => []).then(c => { const m = {}; [...a, ...b, ...c].forEach(x => { if (x.Model_Name) m[x.Model_Name.trim().toUpperCase()] = { id: x.Model_ID, name: x.Model_Name.trim(), make: x.Make_Name }; }); return Object.values(m).sort((p, q) => p.name.localeCompare(q.name)); })));
  const vpicModelsAll = make => vpic('GetModelsForMake/' + encodeURIComponent(make), 60).catch(() => []);

  /* ---------- commercial adapters (disabled by default) ---------- */
  // Each adapter calls OUR server-side proxy (e.g. a Supabase Edge Function holding the key). Configure in
  // js/config.js → DRIVE_CONFIG.providers = { carapi: { proxy: 'https://…/functions/v1/carapi' } }.
  const ADAPTERS = {
    carapi: { name: 'CarAPI', url: 'https://carapi.app/', gives: 'trims, specifications, engines' },
    autodev: { name: 'Auto.dev', url: 'https://auto.dev/', gives: 'VIN specs, listings, imagery' }
  };
  function adapterCfg(id) { const P = (window.DRIVE_CONFIG && window.DRIVE_CONFIG.providers) || {}; return P[id] && P[id].proxy ? P[id] : null; }
  async function adapter(id, op, params) {
    const c = adapterCfg(id); if (!c) return { disabled: true };
    const tok = D.net && D.net.on() ? await D.net.token().catch(() => null) : null;
    const r = await rfetch(id, c.proxy + '?op=' + encodeURIComponent(op) + '&' + new URLSearchParams(params), { headers: tok ? { Authorization: 'Bearer ' + tok } : {} }, 2);
    return r.json();
  }

  /* ---------- reference sheet matching ---------- */
  const fuzzyModel = (a, b) => { const x = compact(a), y = compact(b); return !!x && !!y && (x === y || x.startsWith(y) || y.startsWith(x)); };
  // Reference entries that genuinely describe this configuration: same make, model family, a model year the
  // entry covers, and (when known) the same displacement and drive. More than one → ambiguous → caller asks.
  const MK = m => compact(m).replace(/^mercedesamg$/, 'mercedesbenz').replace(/^ram$/, 'dodge');
  const GENERIC_TRIM = /^(base|coupe|sedan|hatchback|convertible|premium|premium plus|s|se|sel|le|xle|lx|ex|sport|touring|limited|club|performance|\d\.\d.*)$/i;
  function ptCompatible(v, c) {
    if (!c) return true;
    if (c.d && v.disp && Math.abs(c.d - v.disp) >= 0.16) return false;
    if (c.c && v.cyl && c.c !== v.cyl) return false;
    const ev = /electric/i.test(c.f || '') || c.a === 'EV'; if (v.fuel && (v.fuel === 'Electric') !== ev) return false;
    if (v.asp && c.d) { const vt = /turbo/i.test(v.asp), vs = /super/i.test(v.asp), ct = /T/.test(c.asp || ''), cs = /S/.test(c.asp || ''); if (vt !== ct || vs !== cs) return false; }
    if (c.dr && v.drive) { const a = driveOf(c.dr), b = v.drive; if (!(a === b || (/AWD|4WD/.test(a) && /AWD|4WD/.test(b)))) return false; }
    if (c.t && v.trans) { const man = /manual/i.test(c.t) && !/AM/.test(c.t), vman = /manual/i.test(v.trans) && !/dual|automated/i.test(v.trans), vauto = /auto|dual|dct|pdk|cvt|single/i.test(v.trans) && !/manual/i.test(v.trans); if ((man && vauto) || (!man && vman)) return false; }
    return true;
  }
  /* DRIVE reference-sheet entries that describe exactly this configuration (model year covered, same
     powertrain; distinctive variants like "Z06" or "Type R" must also be named in the EPA model or the
     chosen trim when a sibling configuration shares their powertrain). Anything ambiguous → []. */
  function referenceFor(make, famName, year, cfg, siblings, trimHint) {
    const L = (D.VEH || []).filter(v => MK(v.make) === MK(make) && year >= v.yrs[0] && year <= v.yrs[1] && (fuzzyModel(v.model, famName) || (cfg && cfg.m && fuzzyModel(v.model, cfg.m)) || fuzzyModel(v.model.replace(/^(GR|AMG)\s/, ''), famName)) && ptCompatible(v, cfg));
    return L.filter(v => {
      const distinct = (v.model + ' ' + (GENERIC_TRIM.test(v.trim || '') ? '' : v.trim)).replace(new RegExp('^' + famName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '').trim();
      if (!distinct || !cfg) return true;
      const shared = (siblings || []).filter(x => x !== cfg && x.k !== cfg.k && ptCompatible(v, x)).length;
      if (!shared) return true;
      const toks = norm(distinct).split(' ').filter(t => t.length > 1), hay = norm((cfg.m || '') + ' ' + (trimHint || ''));
      return toks.length && toks.every(t => hay.includes(t));
    });
  }

  /* ---------- normalized fields ---------- */
  function driveOf(d) { d = (d || '').toLowerCase(); return /4-wheel|4wd|part-time/.test(d) ? '4WD' : /all-wheel|awd/.test(d) ? 'AWD' : /rear/.test(d) ? 'RWD' : /front/.test(d) ? 'FWD' : d ? d : ''; }
  function transOf(t) { if (!t) return null; const m = t.match(/^(Automatic|Manual)\s*\(?([A-Z-]*?)(\d+)?\)?$/i); const kind = /manual/i.test(t) ? 'Manual' : /variable|CVT|AV/i.test(t) ? 'CVT' : /AM-?S|AM\d|DCT/i.test(t) ? 'Dual-clutch' : 'Automatic'; const g = (t.match(/(\d+)\)?\s*$/) || [])[1]; return { kind, gears: g ? +g : null, raw: t, text: (g ? g + '-speed ' : '') + (kind === 'Dual-clutch' ? 'automated manual / dual-clutch' : kind.toLowerCase()) }; }
  function aspOf(c) { const a = c.asp || ''; return a === 'TS' ? 'Twincharged' : a === 'T' ? 'Turbocharged' : a === 'S' ? 'Supercharged' : (c.d ? 'Naturally aspirated' : null); }
  function engineText(c) {
    if (/electric/i.test(c.f || '') || c.a === 'EV') return 'Electric' + (c.mot ? ' (' + c.mot + ')' : '');
    const bits = []; if (c.d) bits.push(c.d.toFixed(1) + 'L'); const a = c.asp === 'T' ? 'Turbo' : c.asp === 'S' ? 'Supercharged' : c.asp === 'TS' ? 'Twincharged' : ''; if (a) bits.push(a);
    if (c.c) bits.push((c.c === 4 && /boxer|H4|horizontally/i.test(c.e || '') ? 'Flat-' : c.c >= 6 && c.c !== 5 ? 'V' : c.c === 4 || c.c === 3 || c.c === 5 ? 'I' : '') + c.c);
    if (/hybrid/i.test(c.a || '') || /HEV|hybrid/i.test(c.e || '')) bits.push(c.a === 'Plug-in Hybrid' ? 'plug-in hybrid' : 'hybrid');
    return bits.join(' ').replace(/\bV(\d+)\b/, (m, n) => +n === 6 && /inline|straight|I6/i.test(c.e || '') ? 'I6' : m);
  }
  const fuelOf = c => /electric/i.test(c.f || '') ? 'Electric' : /diesel/i.test(c.f || '') ? 'Diesel' : c.a === 'Plug-in Hybrid' ? 'Plug-in hybrid' : c.a === 'Hybrid' || /hybrid/i.test(c.e || '') ? 'Hybrid' : /cng|natural gas/i.test(c.f || '') ? 'CNG' : /e85/i.test(c.f || '') ? 'Flex fuel' : c.f ? 'Gasoline' : null;
  const bodyOf = vc => { vc = (vc || '').toLowerCase(); return /pickup/.test(vc) ? 'truck' : /sport utility|suv/.test(vc) ? 'suv' : /two seater/.test(vc) ? 'roadster' : /wagon/.test(vc) ? 'wagon' : /minivan|van/.test(vc) ? 'van' : /minicompact|subcompact/.test(vc) ? 'coupe' : 'sedan'; };
  function cfgLabel(c) {
    const t = transOf(c.t);
    return [c.m !== c.famName ? c.m : null, engineText(c), t && t.text, driveOf(c.dr)].filter(Boolean).join(' · ');
  }
  // A car's catalog configuration → the flat field set the rest of the app uses (D.st.factory)
  function flatten(cf) {
    if (!cf) return {};
    const c = cf.c || {}, t = transOf(c.t);
    const o = { make: cf.make, model: cf.famName || cf.model || c.m, trim: cf.trim || '', year: cf.year, gen: cf.gen ? cf.gen.label : '', engine: engineText(c) || null, disp: c.d || null, cyl: c.c || null, asp: aspOf(c), trans: t ? t.text : null, gears: t ? t.gears : null, drive: driveOf(c.dr) || null, fuel: fuelOf(c), body: bodyOf(c.vc), cls: c.vc || null, mpg: c.mpg && c.mpg[2] || null, mpgCity: c.mpg && c.mpg[0] || null, mpgHwy: c.mpg && c.mpg[1] || null, evRange: c.evr || null, hp: null, tq: null, lb: null, z60: null, top: null, msrp: null };
    if (cf.vin) { if (cf.vin.hp) o.hp = cf.vin.hp; }
    return o;
  }

  /* ---------- provenance-tagged specification list ---------- */
  const SRC = {
    epa: { name: 'EPA / DOE fuel economy data', url: 'https://www.fueleconomy.gov/' },
    vpic: { name: 'NHTSA vPIC (VIN decode)', url: 'https://vpic.nhtsa.dot.gov/' },
    wiki: { name: 'Wikipedia', url: 'https://en.wikipedia.org/' },
    ref: { name: 'DRIVE reference sheet', url: null },
    user: { name: 'Entered by you', url: null },
    calc: { name: 'Calculated by DRIVE', url: null }
  };
  // Returns [{group, key, label, value(number|string), unit, src, cls, id, date, note}]
  function specs(car) {
    const out = [], cf = car.cfg || null, c = cf && cf.c || {}, v = car.vid ? D.vById(car.vid) : null, u = car.spec || {};
    const vOK = v && (!car.year || (car.year >= v.yrs[0] && car.year <= v.yrs[1]));
    const epaId = c.ids ? 'epa:' + c.ids.join(',') : null, date = cf && cf.at ? cf.at.slice(0, 10) : null;
    const add = (group, key, label, value, unit, src, cls, extra) => { if (value == null || value === '' || (typeof value === 'number' && !isFinite(value))) return; out.push(Object.assign({ group, key, label, value, unit: unit || '', src, cls: cls || 'reported', id: src === 'epa' ? epaId : null, date: src === 'epa' || src === 'vpic' ? date : null }, extra || {})); };
    // identity
    const idSrc = !cf ? (v ? 'ref' : 'user') : cf.src === 'vin' ? 'vpic' : cf.src === 'epa' ? 'epa' : cf.src === 'ref' ? 'ref' : 'user';
    add('Overview', 'make', 'Manufacturer', (cf && cf.make) || (v && v.make) || u.make, '', idSrc);
    add('Overview', 'model', 'Model', (cf && (cf.model || c.m)) || (v && v.model) || u.model, '', idSrc);
    add('Overview', 'year', 'Model year', car.year ? String(car.year) : null, '', idSrc);
    if (cf && cf.gen) add('Overview', 'gen', 'Generation', cf.gen.label + (cf.gen.years ? ' (' + cf.gen.years[0] + '–' + (cf.gen.years[1] && cf.gen.years[1] <= NOW_Y ? cf.gen.years[1] : 'present') + ')' : ''), '', 'wiki', 'reported', { note: cf.gen.pick === 'user' ? 'Chosen by you; this model year spans more than one generation' : null, url: cf.gen.url });
    else if (vOK && v.gen) add('Overview', 'gen', 'Generation', v.gen, '', 'ref');
    const trim = cf && cf.trim || (vOK && v.trim !== 'Base' ? v.trim : '') || u.trim;
    if (trim) add('Overview', 'trim', 'Trim', trim, '', cf && cf.trimSrc === 'vin' ? 'vpic' : cf && cf.trimSrc === 'user' ? 'user' : vOK && v.trim === trim ? 'ref' : 'user', 'reported', cf && cf.trimSrc === 'user' ? { note: 'Selected by you, not confirmed by the VIN' } : null);
    add('Overview', 'class', 'Vehicle class', c.vc, '', 'epa');
    add('Overview', 'body', 'Body style', cf && cf.vin && cf.vin.body || u.body && !cf ? u.body : null, '', cf && cf.vin && cf.vin.body ? 'vpic' : 'user');
    // powertrain
    add('Powertrain', 'engine', 'Engine', engineText(c) || (vOK && v.engine) || u.engine, '', c.d || c.mot ? 'epa' : vOK && v.engine ? 'ref' : 'user');
    if (c.e) add('Powertrain', 'engdesc', 'Engine notes (EPA)', c.e, '', 'epa');
    add('Powertrain', 'disp', 'Displacement', c.d || (vOK && v.disp) || u.disp, 'L', c.d ? 'epa' : vOK && v.disp ? 'ref' : 'user');
    add('Powertrain', 'cyl', 'Cylinders', c.c || (vOK && v.cyl) || u.cyl, '', c.c ? 'epa' : vOK && v.cyl ? 'ref' : 'user');
    add('Powertrain', 'asp', 'Aspiration', aspOf(c) || (vOK && v.asp), '', c.d ? 'epa' : 'ref');
    const hpV = vOK && v.hp ? ['ref', v.hp] : cf && cf.vin && cf.vin.hp ? ['vpic', cf.vin.hp] : u.hp ? ['user', u.hp] : null;
    if (hpV) add('Powertrain', 'hp', 'Power', hpV[1], 'hp', hpV[0], hpV[0] === 'user' ? 'user' : 'claim');
    const tqV = vOK && v.tq ? ['ref', v.tq] : u.tq ? ['user', u.tq] : null;
    if (tqV) add('Powertrain', 'tq', 'Torque', tqV[1], 'lb-ft', tqV[0], tqV[0] === 'user' ? 'user' : 'claim');
    const t = transOf(c.t);
    add('Powertrain', 'trans', 'Transmission', t ? t.text : (vOK && v.trans) || u.trans, '', t ? 'epa' : vOK && v.trans ? 'ref' : 'user');
    if (c.td) add('Powertrain', 'transd', 'Transmission notes (EPA)', c.td, '', 'epa');
    add('Powertrain', 'drive', 'Drivetrain', driveOf(c.dr) || (vOK && v.drive) || u.drive, '', c.dr ? 'epa' : vOK && v.drive ? 'ref' : 'user');
    add('Powertrain', 'fuel', 'Fuel', fuelOf(c) || (vOK && v.fuel) || u.fuel, '', c.f ? 'epa' : vOK && v.fuel ? 'ref' : 'user');
    if (c.mot) add('Powertrain', 'motor', 'Electric motor', c.mot, '', 'epa');
    // efficiency
    if (c.mpg) { const L = c.mpge ? 'MPGe' : 'mpg'; add('Efficiency', 'mpgc', 'City', c.mpg[0], L, 'epa'); add('Efficiency', 'mpgh', 'Highway', c.mpg[1], L, 'epa'); add('Efficiency', 'mpg', 'Combined', c.mpg[2], L, 'epa'); }
    add('Efficiency', 'evr', 'Electric range', c.evr, 'mi', 'epa');
    add('Efficiency', 'kwh', 'Energy use', c.kwh100, 'kWh/100 mi', 'epa');
    add('Efficiency', 'c240', 'Charge time at 240 V', c.c240, 'h', 'epa');
    if (c.ss) add('Efficiency', 'ss', 'Engine start-stop', 'Yes', '', 'epa');
    // performance (reference sheet = manufacturer claims unless marked tested)
    if (vOK) {
      if (v.lb) add('Performance', 'lb', 'Curb weight', v.lb, 'lb', 'ref', (v.est || []).includes('lb') ? 'estimate' : 'claim');
      if (v.z60c) add('Performance', 'z60', '0–60 mph', v.z60c, 's', 'ref', 'claim');
      if (v.z100) add('Performance', 'z100', '0–100 km/h', v.z100, 's', 'ref', 'claim');
      if (v.tested && v.tested.z60) add('Performance', 'z60t', '0–60 mph (independent test)', v.tested.z60, 's', 'ref', 'tested', { note: v.tested.src || null });
      if (v.qm) add('Performance', 'qm', 'Quarter mile', v.qm, 's', 'ref', 'claim');
      if (v.top) add('Performance', 'top', 'Top speed', v.top, 'mph', 'ref', 'claim');
      if (v.msrp) add('Ownership', 'msrp', 'Original MSRP (base, launch year)', v.msrp, 'USD', 'ref', (v.est || []).includes('msrp') ? 'estimate' : 'claim');
      if (v.fuelCap) add('Efficiency', 'fuelcap', 'Fuel capacity', v.fuelCap, 'gal', 'ref', 'claim');
      if (v.hp && v.lb && !(v.est || []).includes('lb')) add('Performance', 'pw', 'Power-to-weight', Math.round(v.lb / v.hp * 10) / 10, 'lb/hp', 'calc', 'calc', { note: 'From the reference sheet\'s power and curb weight' });
    }
    // generation facts (Wikipedia) — text as published, for the whole generation
    const g = cf && cf.gen;
    if (g) {
      const gx = (k, l, val) => { if (val && val.length) add('Generation', k, l, val.slice(0, 6).map(x => String(x).replace(/[,;]\s*$/, '')).join(' · '), '', 'wiki', 'reported', { note: 'Applies to the ' + D.genName(g.label) + ' as a whole', url: g.url }); };
      gx('gbody', 'Body styles', g.body); gx('glayout', 'Layout', g.layout); gx('geng', 'Engines offered', g.engine); gx('gtrans', 'Transmissions offered', g.transmission);
      gx('gwb', 'Wheelbase', g.wheelbase); gx('glen', 'Length', g.length); gx('gwid', 'Width', g.width); gx('ghei', 'Height', g.height); gx('gwt', 'Curb weight (range)', g.weight); gx('gasm', 'Assembly', g.assembly);
      if (g.productionText) add('Generation', 'gprod', 'Production', g.productionText, '', 'wiki', 'reported', { url: g.url });
    }
    // owner corrections always shown as user-entered
    Object.keys(u).forEach(k => { const L = { hp: 'Power', tq: 'Torque', lb: 'Curb weight', z60: '0–60 mph' }[k]; if (L && !out.some(o => o.key === k && o.src === 'user')) add('Your entries', 'u' + k, L + ' (your figure)', u[k], { hp: 'hp', tq: 'lb-ft', lb: 'lb', z60: 's' }[k], 'user', 'user'); });
    // engine / transmission picked by the owner from the generation's Wikipedia list
    const us = u.srcs || {};
    out.forEach(o => { if (o.src === 'user' && us[o.key] === 'wiki') { o.src = 'wiki'; o.note = 'You picked this from the ' + (cf && cf.gen ? D.genName(cf.gen.label) : 'generation') + '\'s engine and gearbox list on Wikipedia. It applies to the generation as a whole and isn\'t checked against your car.'; if (cf && cf.gen && cf.gen.url) o.url = cf.gen.url; } });
    return out;
  }

  /* ---------- search ---------- */
  const MAKE_ALIAS = { chevy: 'chevrolet', chev: 'chevrolet', vw: 'volkswagen', volkswagon: 'volkswagen', vdub: 'volkswagen', merc: 'mercedes-benz', mercedes: 'mercedes-benz', benz: 'mercedes-benz', mb: 'mercedes-benz', bimmer: 'bmw', beemer: 'bmw', lambo: 'lamborghini', caddy: 'cadillac', alfa: 'alfa romeo', aston: 'aston martin', landy: 'land rover', range: 'land rover', mazdaspeed: 'mazda', scion: 'scion', datsun: 'datsun', vette: 'chevrolet' };
  let DOCS = null;
  function lev(a, b, max) { if (Math.abs(a.length - b.length) > max) return max + 1; const v = Array(b.length + 1).fill(0).map((_, i) => i); for (let i = 1; i <= a.length; i++) { let p = v[0]; v[0] = i; let mn = v[0]; for (let j = 1; j <= b.length; j++) { const t = v[j]; v[j] = Math.min(v[j] + 1, v[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; mn = Math.min(mn, v[j]); } if (mn > max) return max + 1; } return v[b.length]; }
  async function docs() {
    if (DOCS) return DOCS;
    const I = await index(), S = await genSeed(); DOCS = [];
    const famGen = {}; Object.values(S.fams || {}).forEach(F => (F.families || []).concat([titleFam(F)]).forEach(n => { famGen[slug(F.make) + '/' + slug(n)] = F; }));
    for (const f of I.fams) {
      const F = famGen[f.id];
      const toks = new Set([...norm(f.make).split(' '), ...norm(f.name).split(' '), compact(f.name), ...f.models.flatMap(m => [...norm(m).split(' '), compact(m)])]);
      (f.refs || []).forEach(id => { const r = D.vById(id); if (r) [r.model, r.trim, r.gen].forEach(x => { norm(x).split(' ').forEach(t => t.length > 1 && toks.add(t)); toks.add(compact(x)); }); });
      (F && F.families || []).forEach(a => { norm(a).split(' ').forEach(t => toks.add(t)); toks.add(compact(a)); });
      (F && F.aliases || []).forEach(a => { norm(a).split(' ').forEach(t => toks.add(t)); toks.add(compact(a)); });
      Object.entries(MAKE_ALIAS).forEach(([a, m]) => { if (slug(m) === f.makeId) toks.add(a); });
      const gl = (F ? F.gens : []).map(g => ({ g, codes: [g.code, ...(g.alt || []), g.modelCode, g.label].filter(Boolean).flatMap(x => String(x).split(/[\/,;]| and /)).map(compact).filter(x => x.length >= 2), eng: (g.engineCodes || []).map(compact) }));
      DOCS.push({ f, toks: [...toks].filter(Boolean), gl, pop: Math.log(1 + f.n) });
    }
    // reference-sheet vehicles also index their generation codes/trims (e.g. "Type R", "GT3 RS")
    return DOCS;
  }
  function parseQ(q) {
    // '13 → 2013; a bare two-digit token next to other words reads as a year too ("corolla 05", "civic 98")
    let raw = norm(q).replace(/'(\d{2})\b/g, (m, y) => (+y > 30 ? '19' : '20') + y);
    const parts = raw.split(' ').filter(Boolean);
    if (parts.length > 1 && !parts.some(t => /^(19|20)\d{2}$/.test(t))) raw = parts.map(t => /^(0\d|1\d|2[0-7]|[6-9]\d)$/.test(t) ? (+t > 30 ? '19' : '20') + t : t).join(' ');
    let year = null; const toks = [];
    raw.split(' ').filter(Boolean).forEach(t => { if (/^(19[0-9]{2}|20[0-4][0-9])$/.test(t) && !year) year = +t; else toks.push(t); });
    return { year, toks, raw };
  }
  function tokScore(t, d) {
    const c = t.replace(/[ .]/g, ''); let best = 0;
    for (const x of d.toks) {
      if (x === t || x === c) return 10;
      if (x.startsWith(c) && c.length >= 2) best = Math.max(best, 6 + Math.min(3, c.length / 3));
      else if (c.length >= 4 && x.length >= 4 && lev(c, x, c.length >= 7 ? 2 : 1) <= (c.length >= 7 ? 2 : 1)) best = Math.max(best, 4);
    }
    return best;
  }
  async function search(q, opt) {
    opt = opt || {}; const I = await index(); const P = parseQ(q); const ds = await docs(); const R = [];
    if (!P.toks.length && !P.year) return [];
    for (const d of ds) {
      let s = 0, ok = true, genHit = null, engHit = null, facelift = false;
      for (const t of P.toks) {
        let v = tokScore(t, d);
        if (v < 6) {
          const c = compact(t), fl = /^(.+?)5$/.test(c) && /\.5$/.test(t) ? c.slice(0, -1) : null;
          for (const x of d.gl) {
            if (x.codes.includes(c) || (fl && x.codes.includes(fl))) { v = Math.max(v, 9); genHit = x.g; facelift = !!fl && !x.codes.includes(c); break; }
            if (c.length >= 3 && x.eng.some(e => e === c || e.startsWith(c))) { v = Math.max(v, 8); engHit = engHit || []; engHit.push(x.g); }
          }
        }
        if (!v) { ok = false; break; }
        s += v;
      }
      if (!ok) continue;
      if (P.year) { if (!d.f.years.includes(P.year)) { if (!P.toks.length) continue; s -= 8; } else s += 6; }
      if (genHit && P.year && genHit.years && !(P.year >= genHit.years[0] && P.year <= (genHit.years[1] || NOW_Y + 1))) s -= 4;
      s += d.pop * 0.6 + (d.f.y1 >= NOW_Y - 3 ? 0.5 : 0);
      R.push({ type: genHit ? 'gen' : engHit ? 'engine' : P.year && d.f.years.includes(P.year) ? 'year' : 'family', fam: d.f, year: P.year && d.f.years.includes(P.year) ? P.year : null, gen: genHit, facelift, engGens: engHit, score: s });
    }
    R.sort((a, b) => b.score - a.score);
    // engine searches: expand into one row per matching generation
    const out = [];
    for (const r of R) { if (r.type === 'engine' && r.engGens) { r.engGens.slice(0, 3).forEach(g => out.push(Object.assign({}, r, { gen: g }))); } else out.push(r); if (out.length >= (opt.limit || 30)) break; }
    return out;
  }

  /* ---------- submissions, corrections, overrides ---------- */
  function queue() { return D.S.vdsQueue = D.S.vdsQueue || []; }
  async function submit(kind, payload) {
    const item = { id: 'q' + Date.now().toString(36), kind, payload, t: Date.now(), sent: false };
    queue().push(item); D.save();
    if (D.net && D.net.on()) { try { await D.net.rpc('catalog_submit', { pkind: kind, ppayload: payload }); item.sent = true; D.save(); } catch (e) { item.err = e.message; } }
    return item;
  }

  /* ---------- diagnostics ---------- */
  async function diagnostics() {
    const I = await index(), S = await genSeed(); const keys = await idbKeys();
    const gF = Object.values(S.fams || {}); const gens = gF.reduce((a, F) => a + F.gens.length, 0), photos = gF.reduce((a, F) => a + F.gens.filter(g => g.photo).length, 0);
    const runtime = keys.filter(k => /wiki:art:/.test(k)).length;
    const hits = st.mem + st.device + st.server + st.stale, all = hits + st.miss;
    return {
      catalog: { version: I.v, makes: I.makes.length, families: I.fams.length, modelYears: I.counts.modelYears || null, configs: I.counts.configs || null, rows: I.counts.rows || null, error: I.error || null },
      gens: { families: gF.length, generations: gens, photos, built: S.built || null, runtime },
      reference: { vehicles: (D.VEH || []).length, photos: Object.keys(D.PHOTOS || {}).length, perf: (D.VEH || []).filter(v => v.z60 || v.hp).length },
      cache: { entries: keys.length, hitRate: all ? hits / all : null, st: Object.assign({}, st, { prov: undefined }) },
      providers: Object.assign({ catalog: prov('catalog'), vpic: prov('vpic'), wiki: prov('wiki'), commons: prov('commons') }, Object.fromEntries(Object.keys(ADAPTERS).map(k => [k, Object.assign({ enabled: !!adapterCfg(k) }, ADAPTERS[k], st.prov[k] || {})]))),
      queue: queue().slice(), conflicts: (D.S.vdsConflicts || []).slice()
    };
  }

  D.vds = { index, refsFor, famLook, famPhoto, famLabel, localize, shard, configs, familyYears, gens, genFor, wikiArticle, commonsPhoto, photo, vpic, vpicMakes, vpicModels, vpicModelsAll, adapter, ADAPTERS, referenceFor, flatten, specs, search, parseQ, cfgLabel, engineText, transOf, driveOf, fuelOf, bodyOf, aspOf, submit, queue, diagnostics, clearCache: async () => { mem.clear(); await idbClear(); }, SRC, slug, norm, compact, stats: st };
})(window.D);
