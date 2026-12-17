#!/usr/bin/env node
/* Builds data/catalog/gen.json: model-family generations from Wikipedia, with generation-specific
 * photos whose licences are read from their Wikimedia Commons file pages.
 *
 *   node tools/catalog/build-gen.js [--only "Audi_S4,BMW_M3"] [--limit N]
 *
 * Polite crawling: requests are spaced out, 429 responses are honoured (Retry-After), every response
 * is cached under tools/catalog/.cache so a re-run only fetches what's new. Requires `npm i linkedom`
 * in tools/catalog and curl on PATH (curl is used because it respects the system proxy settings). */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');
const { DOMParser } = require('linkedom');
const W = require('../../js/wikigen.js');
const SEED = require('./families.json');
const ROOT = path.join(__dirname, '../..'), CACHE = path.join(__dirname, '.cache'), OUT = path.join(ROOT, 'data/catalog/gen.json');
fs.mkdirSync(CACHE, { recursive: true });
const UA = 'DRIVE-catalog-build/1.0 (vehicle generation index; low-rate)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const args = process.argv.slice(2), only = (args[args.indexOf('--only') + 1] || '').split(',').filter(a => args.includes('--only') && a), limit = args.includes('--limit') ? +args[args.indexOf('--limit') + 1] : 1e9;
const last = {};
async function get(url, host) {
  const key = crypto.createHash('sha1').update(url).digest('hex'), f = path.join(CACHE, key);
  if (fs.existsSync(f)) { const c = fs.readFileSync(f, 'utf8'); return c === '__404__' ? null : c; }
  for (let attempt = 0; attempt < 8; attempt++) {
    const gap = host === 'commons' ? 3000 : 4000, wait = (last[host] || 0) + gap - Date.now(); if (wait > 0) await sleep(wait);
    last[host] = Date.now();
    let out; try { out = execFileSync('curl', ['-s', '-L', '--max-redirs', '3', '-m', '60', '-A', UA, '-D', '-', url], { maxBuffer: 64 << 20 }).toString('utf8'); } catch (e) { await sleep(5000); continue; }
    const i = out.indexOf('\r\n\r\n', out.lastIndexOf('HTTP/')); const head = out.slice(0, i), body = out.slice(i + 4);
    const st = +((head.match(/HTTP\/[\d.]+ (\d+)/g) || []).pop() || ' 0').split(' ')[1];
    if (st === 200) { fs.writeFileSync(f, body); return body; }
    if (st === 404 || st === 400) { fs.writeFileSync(f, '__404__'); return null; }
    const ra = +((head.match(/retry-after:\s*(\d+)/i) || [])[1] || 20);
    process.stderr.write(`  ${st} on ${url.slice(0, 90)} · waiting ${ra + 2}s\n`); await sleep((ra + 2) * 1000);
  }
  throw new Error('gave up on ' + url);
}
const enc = t => encodeURIComponent(t.replace(/ /g, '_')).replace(/%2F/g, '/');
// the REST API needs '/' in a title encoded, or it answers 400
const article = async t => { const h = await get('https://en.wikipedia.org/api/rest_v1/page/html/' + encodeURIComponent(t.replace(/ /g, '_')), 'wiki'); return h ? new DOMParser().parseFromString(h, 'text/html') : null; };
function thumb(file, w) {
  const n = file.replace(/^File:/, '').replace(/ /g, '_'), h = crypto.createHash('md5').update(n).digest('hex');
  const ext = /\.(tiff?)$/i.test(n) ? '.jpg' : /\.svg$/i.test(n) ? '.png' : '';
  return `https://upload.wikimedia.org/wikipedia/commons/thumb/${h[0]}/${h.slice(0, 2)}/${encodeURIComponent(n)}/${w}px-${encodeURIComponent(n)}${ext}`;
}
async function imageMeta(file) {
  const h = await get('https://commons.wikimedia.org/wiki/' + enc(file), 'commons');
  if (!h) return null; // not on Commons (e.g. a local non-free file) → never used
  const m = W.commonsMeta(new DOMParser().parseFromString(h, 'text/html'));
  if (!m.free) return null;
  return { file, page: 'https://commons.wikimedia.org/wiki/' + enc(file), license: m.license, licenseUrl: m.licenseUrl, author: m.author, t500: thumb(file, 500), t960: thumb(file, 960) };
}
(async () => {
  const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { fams: {} };
  const res = { v: 1, built: new Date().toISOString(), source: 'Wikipedia (text CC BY-SA 4.0) · photos: Wikimedia Commons, licence per image', fams: prev.fams || {} };
  let n = 0;
  for (const s of SEED) {
    if (only.length && !only.includes(s.title)) continue;
    if (n++ >= limit) break;
    process.stderr.write(`${n}. ${s.title}\n`);
    try {
      const doc = await article(s.title); if (!doc) { process.stderr.write('  no article\n'); continue; }
      let gens = W.parseGenerations(doc, s.title);
      if (!gens.length) { const lead = W.parseLead(doc); if (lead) gens = [Object.assign({ head: s.title, article: s.title, single: true, label: s.label || 'Current generation', slug: 'g1' }, lead)]; gens.forEach(g => { g.years = g.modelYears || g.production || null; g.yearsBasis = g.modelYears ? 'model years' : g.production ? 'production' : null; }); }
      for (const g of gens) {
        if (g.main && (!g.years || (g.years[1] || 9999) >= (s.since || 1975))) {
          const d2 = await article(g.main); const lead = d2 && W.parseLead(d2);
          if (lead) { Object.assign(g, lead, { article: g.main }); g.years = g.modelYears || g.production || g.headYears || null; g.yearsBasis = g.modelYears ? 'model years' : g.production ? 'production' : 'heading'; if (!g.code && g.modelCode) { g.code = g.modelCode.split(/[,/;]/)[0].trim(); } }
        }
        if (g.image) { const im = await imageMeta(g.image); if (im) g.photo = im; delete g.image; }
        delete g.infobox; delete g.section;
      }
      res.fams[s.title] = { title: s.title, make: s.make, families: s.families, aliases: s.aliases || [], url: 'https://en.wikipedia.org/wiki/' + enc(s.title), fetched: new Date().toISOString().slice(0, 10), gens };
      fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(res));
      process.stderr.write(`  ${gens.length} generations, ${gens.filter(g => g.photo).length} photos\n`);
    } catch (e) { process.stderr.write('  error ' + e.message + '\n'); }
  }
  fs.writeFileSync(OUT, JSON.stringify(res));
  process.stderr.write('done: ' + Object.keys(res.fams).length + ' families\n');
})();
