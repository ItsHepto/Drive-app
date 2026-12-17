#!/usr/bin/env node
/* Builds data/catalog/photos.json: one representative photo per model family, so every family in the
   catalog has a real image even before (or without) generation-specific photos from build-gen.js.

   Source: the lead image of the model's English Wikipedia article (pageimages), then
   checked on Wikimedia Commons: the file must be on Commons, carry a free licence (CC BY, CC BY-SA, CC0 or
   public domain), be a photo (no SVG/logo/interior/engine shots) and be at least 800 px wide.
   Credits (author, licence, file page) are stored with each photo and shown wherever it appears.

   Usage: node tools/catalog/build-photos.js            (about 10 API requests in total) */
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '../..'), OUT = path.join(ROOT, 'data/catalog/photos.json');
const SEED = require('./families.json');
const UA = 'DRIVE-catalog-builder/1.0 (open-source vehicle catalog; https://github.com/)';
const slug = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// reference-sheet names that aren't Wikipedia article titles
const ALIAS = { 'Audi RS 6 Avant': 'Audi RS 6', 'Audi RS 7 Sportback': 'Audi RS 7', 'Mercedes-Benz GT R': 'Mercedes-AMG GT', 'Mercedes-Benz C 63 S': 'Mercedes-Benz C-Class', 'Mercedes-Benz C 300': 'Mercedes-Benz C-Class', 'Mercedes-Benz G 63': 'Mercedes-Benz G-Class', 'Hyundai Ioniq 5 N': 'Hyundai Ioniq 5' };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getJSON(url) {
  for (let i = 0; i < 10; i++) {
    let out; try { out = execFileSync('curl', ['-s', '-m', '60', '-A', UA, '-w', '\n%{http_code}', url], { maxBuffer: 64 << 20 }).toString('utf8'); } catch (e) { await sleep(5000); continue; }
    const k = out.lastIndexOf('\n'), st = +out.slice(k + 1), body = out.slice(0, k);
    if (st === 200) return JSON.parse(body);
    process.stderr.write(`  ${st} · retrying in 30s\n`); await sleep(30000);
  }
  throw new Error('gave up on ' + url.slice(0, 120));
}
const q = o => Object.entries(o).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
function thumb(file, w) {
  const n = file.replace(/^File:/, '').replace(/ /g, '_'), h = crypto.createHash('md5').update(n).digest('hex');
  return `https://upload.wikimedia.org/wikipedia/commons/thumb/${h[0]}/${h.slice(0, 2)}/${encodeURIComponent(n)}/${w}px-${encodeURIComponent(n)}`;
}
const strip = h => String(h || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#039;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

(async () => {
  // 1. families to cover: Wikipedia seed families + DRIVE reference-sheet families
  const T = new Map(); // article title → Set(famIds)
  const addT = (title, id) => { if (!T.has(title)) T.set(title, new Set()); T.get(title).add(id); };
  for (const F of SEED) {
    const ms = slug(F.make), tn = F.title.startsWith(F.make + ' ') ? F.title.slice(F.make.length + 1) : F.title;
    addT(F.title, ms + '/' + slug(tn)); (F.families || []).forEach(n => addT(F.title, ms + '/' + slug(n)));
  }
  const ctx = { window: { D: {} } }; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/vehicles.js'), 'utf8'), ctx);
  const covered = new Set([].concat(...[...T.values()].map(s => [...s])));
  for (const r of ctx.window.D.VEH || []) {
    const mk = r.make === 'Mercedes-AMG' ? 'Mercedes-Benz' : r.make, base = r.model.replace(/^(AMG)\s/, ''), id = slug(mk) + '/' + slug(base);
    if (!covered.has(id)) addT(ALIAS[mk + ' ' + base] || mk + ' ' + base, id);
  }
  const titles = [...T.keys()];
  console.log(titles.length, 'articles');

  // 2. lead images (free licences only), 50 titles per request
  const lead = {}; // requested title → File:name
  for (let i = 0; i < titles.length; i += 50) {
    const part = titles.slice(i, i + 50);
    const j = await getJSON('https://en.wikipedia.org/w/api.php?' + q({ action: 'query', format: 'json', formatversion: 2, redirects: 1, prop: 'pageimages', piprop: 'name', pilicense: 'any', titles: part.join('|') }));
    const back = {}; // resolved title → requested title
    part.forEach(t => back[t] = t);
    (j.query.normalized || []).forEach(n => { back[n.to] = back[n.from] || n.from; });
    (j.query.redirects || []).forEach(n => { back[n.to] = back[n.from] || n.from; });
    (j.query.pages || []).forEach(p => { if (p.pageimage) lead[back[p.title] || p.title] = 'File:' + p.pageimage; });
    await sleep(3000);
  }

  // 3. Commons licence and size checks, 50 files per request
  const files = [...new Set(Object.values(lead))], meta = {};
  for (let i = 0; i < files.length; i += 50) {
    const j = await getJSON('https://commons.wikimedia.org/w/api.php?' + q({ action: 'query', format: 'json', formatversion: 2, prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', titles: files.slice(i, i + 50).join('|') }));
    (j.query.pages || []).forEach(p => { if (p.imageinfo && !p.missing) meta[p.title] = p.imageinfo[0]; });
    (j.query.normalized || []).forEach(n => { if (meta[n.to]) meta[n.from] = meta[n.to]; });
    await sleep(3000);
  }
  const FREE = /^(CC BY(-SA)? [0-9.]+( [a-z]{2,3})?|CC BY(-SA)?|CC0( 1\.0)?|Public domain|PD.*|Attribution|GFDL.*)$/i;
  const out = {}, skipped = [];
  for (const t of titles) {
    const f = lead[t], m = f && meta[f];
    const why = !f ? 'no free lead image' : !m ? 'not on Commons' : (() => {
      const em = m.extmetadata || {}, lic = (em.LicenseShortName || {}).value || '';
      if (!FREE.test(lic.trim())) return 'licence ' + lic;
      if (!/jpe?g|png|webp/.test(m.mime)) return 'not a photo (' + m.mime + ')';
      if (/logo|emblem|badge|interior|dashboard|engine|cockpit|wordmark|diagram/i.test(f)) return 'not an exterior photo';
      if (m.width < 800) return 'too small (' + m.width + ')';
      return null;
    })();
    if (why) { skipped.push(t + ': ' + why); continue; }
    const em = m.extmetadata, y = (/(?:^|[^0-9])((?:19|20)\d{2})(?:[^0-9]|$)/.exec(f.replace(/^File:/, '')) || [])[1];
    const photo = { file: f, page: m.descriptionurl, license: em.LicenseShortName.value.trim(), licenseUrl: (em.LicenseUrl || {}).value || '', author: strip((em.Artist || {}).value).slice(0, 80), w: m.width, h: m.height, year: y ? +y : null, title: t, t500: thumb(f, 500), t960: thumb(f, 960), t1280: m.width >= 1280 ? thumb(f, 1280) : null };
    for (const id of T.get(t)) out[id] = photo;
  }
  fs.writeFileSync(OUT, JSON.stringify({ v: 1, built: new Date().toISOString(), source: 'Wikipedia lead images · photos: Wikimedia Commons, licence per image', fams: out }));
  console.log(Object.keys(out).length, 'family ids with a photo ·', titles.length - skipped.length, 'of', titles.length, 'articles');
  skipped.forEach(s => console.log('  skipped', s));
})();
