#!/usr/bin/env node
/* Builds the DRIVE vehicle catalog from the official EPA / DOE fuel economy dataset
 * (https://www.fueleconomy.gov/feg/epadata/vehicles.csv.zip — US government data, public domain).
 *
 *   node tools/catalog/build-epa.js path/to/vehicles.csv
 *
 * Output (data/catalog/):
 *   index.json       makes + model families + years: everything the search box and browser need, small
 *   m/<make>.json    every configuration for one manufacturer, grouped family → year
 *
 * Hierarchy and identifiers:
 *   make   "audi"              family "audi/s4"            year "audi/s4/2013"
 *   config "audi/s4/2013/<hash>" — hash of the attributes that make a configuration distinct
 *          (model name, displacement, cylinders, aspiration, transmission, drive, fuel, powertrain type).
 *   EPA record ids are kept per configuration as provider identifiers ("epa:<id>"); EPA rows that are
 *   identical in all of those attributes are merged (dedup), different ones never are.
 * Nothing here is estimated: every field is copied from the EPA row or left out. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const src = process.argv[2]; if (!src) { console.error('usage: build-epa.js vehicles.csv   (or --no-epa to build the index from generation data only)'); process.exit(1); }
const NO_EPA = src === '--no-epa';
const OUT = path.join(__dirname, '../../data/catalog');
fs.mkdirSync(path.join(OUT, 'm'), { recursive: true });

function parseCSV(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; continue; }
    if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; } else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; } else if (c !== '\r') f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}
const slug = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const num = v => { const n = parseFloat(v); return isFinite(n) && n !== 0 ? n : null; };
const MAKE_FIX = { 'MINI': 'MINI', 'Mercedes-Benz': 'Mercedes-Benz', 'BMW': 'BMW', 'GMC': 'GMC', 'Ram': 'Ram', 'smart': 'smart' };

const rows = NO_EPA ? [['id']] : parseCSV(fs.readFileSync(src, 'utf8'));
const H = rows.shift().map(h => h.trim()); const col = n => H.indexOf(n);
const need = ['id', 'year', 'make', 'model', 'baseModel', 'VClass', 'drive', 'trany', 'displ', 'cylinders', 'eng_dscr', 'fuelType', 'atvType', 'city08', 'highway08', 'comb08', 'range', 'evMotor', 'tCharger', 'sCharger', 'charge240', 'combE', 'startStop', 'phevComb', 'rangeA', 'mfrCode', 'trans_dscr'];
const missing = NO_EPA ? [] : need.filter(n => col(n) < 0); if (missing.length) console.warn('columns not found (left out):', missing.join(', '));
const g = (r, n) => { const i = col(n); return i < 0 ? '' : (r[i] || '').trim(); };

const makes = {};
let nRows = 0;
for (const r of rows) {
  if (r.length < 10) continue;
  const year = +g(r, 'year'); if (!year) continue;
  nRows++;
  const makeName = MAKE_FIX[g(r, 'make')] || g(r, 'make'), ms = slug(makeName);
  const model = g(r, 'model'), base = g(r, 'baseModel') || model, fs_ = slug(base) || slug(model);
  const asp = (g(r, 'tCharger') === 'T' || /turbo/i.test(g(r, 'eng_dscr')) ? 'T' : '') + (g(r, 'sCharger') === 'S' || /\bS\/?C\b|supercharg/i.test(g(r, 'eng_dscr')) ? 'S' : '');
  const cfg = {
    m: model, vc: g(r, 'VClass') || undefined,
    d: num(g(r, 'displ')) || undefined, c: num(g(r, 'cylinders')) || undefined, asp: asp || undefined,
    t: g(r, 'trany') || undefined, td: g(r, 'trans_dscr') || undefined, dr: g(r, 'drive') || undefined,
    f: g(r, 'fuelType') || undefined, a: g(r, 'atvType') || undefined, e: g(r, 'eng_dscr') || undefined,
    mpg: [num(g(r, 'city08')), num(g(r, 'highway08')), num(g(r, 'comb08'))],
    evr: num(g(r, 'range')) || num(g(r, 'rangeA')) || undefined, kwh100: num(g(r, 'combE')) || undefined,
    mot: g(r, 'evMotor') || undefined, c240: num(g(r, 'charge240')) || undefined, ss: g(r, 'startStop') === 'Y' ? 1 : undefined,
    mfr: g(r, 'mfrCode') || undefined
  };
  if (!cfg.mpg.some(Boolean)) delete cfg.mpg;
  // EVs carry EPA's MPGe in the mpg columns; keep it and mark it so the app can label it MPGe
  if (/electric/i.test(cfg.f || '') || cfg.a === 'EV') cfg.mpge = 1;
  Object.keys(cfg).forEach(k => cfg[k] === undefined && delete cfg[k]);
  const key = [year, ms, fs_, cfg.m, cfg.d, cfg.c, cfg.asp, cfg.t, cfg.dr, cfg.f, cfg.a, cfg.mot].join('|');
  const h = crypto.createHash('sha1').update(key).digest('hex').slice(0, 10);
  const M = makes[ms] = makes[ms] || { name: makeName, fams: {} };
  const F = M.fams[fs_] = M.fams[fs_] || { n: base, models: new Set(), years: {} };
  F.models.add(model);
  const Y = F.years[year] = F.years[year] || {};
  if (Y[h]) { Y[h].ids.push(+g(r, 'id')); } else Y[h] = Object.assign({ k: h, ids: [+g(r, 'id')] }, cfg);
}

const idx = { v: new Date().toISOString().slice(0, 10), source: NO_EPA ? {} : { epa: { name: 'US EPA / DOE fuel economy data (fueleconomy.gov)', url: 'https://www.fueleconomy.gov/feg/download.shtml', rows: nRows } }, makes: [], fams: [] };
// Model families with Wikipedia generation data (data/catalog/gen.json) join the index too, so cars before 1984,
// outside the EPA data or awaiting an EPA rebuild can still be found. Their years come from the generations'
// model years (or production years); they carry no configurations (count 0) — owners enter engine details themselves.
const GENF = path.join(OUT, 'gen.json'); const genYears = {};
if (fs.existsSync(GENF)) {
  const G = JSON.parse(fs.readFileSync(GENF, 'utf8'));
  for (const F of Object.values(G.fams || {})) {
    const ms = slug(F.make), ys = new Set(); (F.gens || []).forEach(g => { if (g.years && g.years[0]) for (let y = g.years[0]; y <= Math.min(g.years[1] || new Date().getFullYear() + 1, new Date().getFullYear() + 1); y++) ys.add(y); });
    if (!ys.size) continue;
    (F.families || []).forEach(n => { const k = ms + '/' + slug(n); genYears[k] = { make: F.make, ms, name: n, years: ys }; });
    // the article's own name ("F-Series") is the family when EPA has none of the listed names
    const tn = String(F.title).replace(/ \(.*\)$/, '').replace(new RegExp('^' + F.make.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' ', 'i'), '');
    genYears[ms + '/' + slug(tn)] = { make: F.make, ms, name: tn, years: ys, primary: true, alt: (F.families || []).map(n => ms + '/' + slug(n)) };
  }
  idx.source.wiki = { name: 'Wikipedia (generations and model years)', url: 'https://en.wikipedia.org/', families: Object.keys(genYears).length };
}
let nCfg = 0;
for (const [ms, M] of Object.entries(makes).sort((a, b) => a[1].name.localeCompare(b[1].name))) {
  const shard = { v: idx.v, make: M.name, id: ms, fams: {} };
  let y0 = 9999, y1 = 0, cnt = 0;
  for (const [fs_, F] of Object.entries(M.fams)) {
    const yrs = Object.keys(F.years).map(Number).sort((a, b) => a - b);
    const out = { n: F.n, models: [...F.models].sort(), years: {} };
    let fc = 0, vc = {};
    for (const y of yrs) { const L = Object.values(F.years[y]).sort((a, b) => (a.m || '').localeCompare(b.m || '') || (a.d || 0) - (b.d || 0)); out.years[y] = L; fc += L.length; L.forEach(c => vc[c.vc] = (vc[c.vc] || 0) + 1); }
    shard.fams[fs_] = out; nCfg += fc; cnt += fc;
    y0 = Math.min(y0, yrs[0]); y1 = Math.max(y1, yrs[yrs.length - 1]);
    const cls = Object.entries(vc).sort((a, b) => b[1] - a[1])[0];
    // years as compact ranges "1992-1994,1997-2025"
    const rng = []; yrs.forEach(y => { const l = rng[rng.length - 1]; if (l && l[1] === y - 1) l[1] = y; else rng.push([y, y]); });
    idx.fams.push([ms + '/' + fs_, idx.makes.length, F.n, rng.map(r => r[0] === r[1] ? '' + r[0] : r[0] + '-' + r[1]).join(','), fc, cls ? cls[0] : '', out.models.filter(m => m !== F.n).slice(0, 12).join('|')]);
  }
  idx.makes.push([ms, M.name, Object.keys(M.fams).length, y0, y1, cnt]);
  fs.writeFileSync(path.join(OUT, 'm', ms + '.json'), JSON.stringify(shard));
}
for (const [k, W] of Object.entries(genYears)) {
  const hit = idx.fams.find(f => f[0] === k);
  const toR = ys => { const yrs = [...ys].sort((a, b) => a - b), rng = []; yrs.forEach(y => { const l = rng[rng.length - 1]; if (l && l[1] === y - 1) l[1] = y; else rng.push([y, y]); }); return rng.map(r => r[0] === r[1] ? '' + r[0] : r[0] + '-' + r[1]).join(','); };
  if (hit) { const ys = new Set(hit[3].split(',').flatMap(r => { const [a, b] = r.split('-').map(Number); return Array.from({ length: (b || a) - a + 1 }, (_, i) => a + i); })); W.years.forEach(y => { if (y < 1984) ys.add(y); }); hit[3] = toR(ys); continue; }  // EPA years stay authoritative from 1984 on
  if (!W.primary || (W.alt || []).some(a => a !== k && idx.fams.some(f => f[0] === a))) continue;  // variant names ("IS 350") only map onto EPA families; they never become families with guessed years
  let mi = idx.makes.findIndex(m => m[0] === W.ms);
  if (mi < 0) { idx.makes.push([W.ms, W.make, 0, 9999, 0, 0]); mi = idx.makes.length - 1; }
  const M = idx.makes[mi], yrs = [...W.years]; M[2]++; M[3] = Math.min(M[3], Math.min(...yrs)); M[4] = Math.max(M[4], Math.max(...yrs));
  idx.fams.push([k, mi, W.name, toR(W.years), 0, '', '']);
}
// rank.json: one compact row per configuration for rankings/comparisons (EPA-measured values only)
const VC = [], vci = v => { let i = VC.indexOf(v); if (i < 0) { VC.push(v); i = VC.length - 1; } return i; };
const rank = { v: idx.v, cols: ['fam', 'year', 'comb', 'city', 'hwy', 'evr', 'displ', 'cyl', 'asp', 'drive', 'fuel', 'trans', 'vclass', 'mpge', 'k'], vclass: VC, rows: [] };
idx.fams.forEach((F, fi) => { const [ms, fs_] = F[0].split('/'); const fam = makes[ms] && makes[ms].fams[fs_]; if (!fam) return; for (const [y, L] of Object.entries(fam.years)) for (const c of Object.values(L)) {
  const dr = /4-Wheel|4WD|Part-time/i.test(c.dr || '') ? '4' : /All-Wheel|AWD/i.test(c.dr || '') ? 'A' : /Rear/i.test(c.dr || '') ? 'R' : /Front/i.test(c.dr || '') ? 'F' : '';
  const fu = c.mpge ? 'E' : c.a === 'Plug-in Hybrid' ? 'P' : c.a === 'Hybrid' || /hybrid/i.test(c.e || '') ? 'H' : /diesel/i.test(c.f || '') ? 'D' : 'G';
  const tr = /manual/i.test(c.t || '') && !/AM/.test(c.t || '') ? 'M' : /variable|AV/i.test(c.t || '') ? 'C' : /AM/.test(c.t || '') ? 'D' : c.t ? 'A' : '';
  rank.rows.push([fi, +y, c.mpg ? c.mpg[2] : 0, c.mpg ? c.mpg[0] : 0, c.mpg ? c.mpg[1] : 0, c.evr || 0, c.d || 0, c.c || 0, c.asp || '', dr, fu, tr, vci(c.vc || ''), c.mpge ? 1 : 0, c.k]);
} });
if (!NO_EPA) fs.writeFileSync(path.join(OUT, 'rank.json'), JSON.stringify(rank));
idx.counts = { makes: idx.makes.length, families: idx.fams.length, configs: nCfg, rows: nRows, modelYears: idx.fams.reduce((s, f) => s + f[3].split(',').reduce((a, r) => { const [x, y] = r.split('-').map(Number); return a + (y ? y - x + 1 : 1); }, 0), 0) };
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(idx));
console.log(JSON.stringify(idx.counts));
