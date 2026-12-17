/* DRIVE — Wikipedia generation parser.
 * Reads a model-family article (Wikipedia REST "page/html" output) and extracts its generations:
 * code, model years / production years, body styles, layout, engines (with engine codes as written),
 * transmissions, dimensions, curb weight and the generation's own infobox photo.
 * Shared by the in-app VehicleDataService (browser DOMParser) and tools/catalog/build.mjs (linkedom).
 * It only reports what the article states; nothing is inferred beyond splitting text into fields. */
(function (root) {
  'use strict';
  const SKIP = /^(background|history|development|overview|sales|production( volumes| figures)?|sales and production|motorsports?|racing|safety|recalls?|awards?|awards and recognition|reception|references|notes|see also|external links|further reading|bibliography|gallery|variants|special (models|editions)|police usage|modifications|international marketing|marketing|concept|concepts|prototypes?|legacy|trivia|in popular culture|reliability|crash test|crash tests|nameplate|naming|derivatives|related|timeline|specifications|engines?|powertrain|design|platform|equipment|features|technology|in media|ratings|criticism|controversy|lawsuits?|military|export|exports|production locations?|assembly)\b/i;
  const ORD = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16 };
  const clean = s => String(s || '').replace(/\[\s*\d+\s*\]|\[\s*[a-z]\s*\]|\[citation needed\]|\[note \d+\]/gi, '').replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
  const NOW = new Date().getFullYear();

  function years(s) {
    if (!s) return null;
    const t = String(s).replace(/[–—−]/g, '-');
    const m = t.match(/((?:19|20)\d{2})(?:\s*-\s*(?:[A-Za-z]+\s+)?((?:19|20)\d{2}|present|current))?/i);
    if (!m) return null;
    const a = +m[1], b = m[2] ? (/^\d/.test(m[2]) ? +m[2] : NOW + 1) : null;
    return b ? [a, Math.max(a, b)] : [a, null];
  }
  // pick the North American line from multi-market infobox values
  function pickNA(text) {
    const lines = clean(text).split('\n').map(x => x.trim()).filter(Boolean);
    return lines.find(l => /north america|united states|\bus\b|u\.s\.|usa|canada/i.test(l)) || lines[0] || '';
  }
  const ENG_STOP = /^(L|V\d{1,2}|I\d|H\d|W\d{1,2}|kW|PS|hp|CVT|DCT|AWD|RWD|FWD|EV|PHEV|HEV|MHEV|SOHC|DOHC|OHV|VVT|TFSI|TSI|TDI|GDI|MPI|SFI|EFI|AMG|GT|GTS|RS|ST|SS|SRT|TRD|NA|US|UK|EU|JDM|AC|DC|CO2|NOx)$/;
  function engineCodes(text) {
    const out = new Set(), t = clean(text);
    const re = /\b([A-Z]{1,4}\d{2,3}[A-Z0-9]{0,6}(?:-[A-Z]{2,5})?|\d[A-Z]{1,3}(?:-[A-Z]{2,6})|[A-Z]{2}\d[A-Z]\d{0,2}|[A-Z]\d{2}[A-Z])\b/g;
    let m; while ((m = re.exec(t))) { const c = m[1]; if (ENG_STOP.test(c) || /^(19|20)\d{2}$/.test(c) || /^[A-Z]\d{2,3}$/.test(c) && /^[TCMP]\d{3}$/.test(c) === false && c.length < 3) continue; if (/^(MY|GEN|NO|SR|LH|RH)\d/.test(c)) continue; out.add(c); }
    return [...out].slice(0, 24);
  }
  function rowsOf(tbl) {
    const R = {}; let img = null, cap = '';
    tbl.querySelectorAll('tr').forEach(tr => {
      const th = tr.querySelector('th'), td = tr.querySelector('td');
      if (!img) { const a = tr.querySelector('a[href*="File:"], [resource*="File:"]'); if (a) { const h = a.getAttribute('href') || a.getAttribute('resource') || ''; const f = decodeURIComponent(h.replace(/^.*?(File:[^?#]+).*$/, '$1')).replace(/_/g, ' '); if (/\.(jpe?g|png|webp|tiff?)$/i.test(f)) { img = f; const c = tr.parentNode && tr.nextElementSibling; cap = c && !c.querySelector('th') ? clean(c.textContent).slice(0, 160) : ''; } } }
      if (th && td) { const k = clean(th.textContent).toLowerCase().replace(/\s+/g, ' '); if (k && !R[k]) R[k] = clean(td.innerText != null ? td.innerText : td.textContent); }
    });
    // innerText isn't available in linkedom; textContent loses <br>, so also keep a line-split version
    tbl.querySelectorAll('tr').forEach(tr => { const th = tr.querySelector('th'), td = tr.querySelector('td'); if (th && td) { const k = clean(th.textContent).toLowerCase().replace(/\s+/g, ' '); const lines = []; td.querySelectorAll('li').forEach(li => lines.push(clean(li.textContent))); if (!lines.length) { const h = td.innerHTML.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(div|p)>/gi, '\n'); const tmp = h.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#(\d+);/g, (a, n) => String.fromCharCode(+n)); lines.push(...clean(tmp).split('\n')); } R[k + '#lines'] = lines.filter(Boolean); } });
    return { R, img, cap };
  }
  function infoboxIn(sec) {
    // the first infobox that belongs to this section (not to a nested subsection)
    for (const t of sec.querySelectorAll('table')) {
      if (!/infobox/.test(t.getAttribute('class') || '')) continue;
      let p = t.parentNode; while (p && p !== sec && !(p.tagName === 'SECTION')) p = p.parentNode;
      if (p === sec) return t;
    }
    return null;
  }
  function headingOf(sec) { const h = sec.querySelector('h1,h2,h3,h4'); return h && h.parentNode === sec ? h : null; }
  function mainArticle(sec) {
    for (const n of sec.querySelectorAll('[role="note"], .hatnote')) {
      let p = n.parentNode; while (p && p !== sec && p.tagName !== 'SECTION') p = p.parentNode; if (p !== sec) continue;
      if (!/main article/i.test(n.textContent)) continue;
      const a = n.querySelector('a[href]'); if (a) return decodeURIComponent(a.getAttribute('href').replace(/^\.\//, '').replace(/#.*$/, ''));
    }
    return null;
  }
  function codeFromHeading(h) {
    const t = h.replace(/[–—−]/g, '-');
    const par = (t.match(/\(([^)]*)\)/) || [])[1] || '';
    const parts = par.split(/[;,]/).map(x => x.trim()).filter(x => x && !/^(?:(?:19|20)\d{2}|present)(\s*-\s*((19|20)\d{2}|present))?$/i.test(x) && !/^\d{4}\s*-/.test(x));
    const lead = t.replace(/\(.*\)/, '').replace(/\bgeneration\b/i, '').trim();
    const ord = (lead.toLowerCase().match(/^(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth)$/) || [])[1];
    let code = null, alt = [];
    if (!ord && lead && lead.length <= 24) code = lead.replace(/\s+(M\d|model|series)$/i, '').trim();
    for (const p of parts) { const q = p.replace(/^(typ|type|model code)\s+/i, m => m); if (!code) code = q; else alt.push(q); }
    return { code, alt, ord: ord ? ORD[ord] : null };
  }
  function parseGenerations(doc, article) {
    const out = [];
    doc.querySelectorAll('style, link, .mw-editsection').forEach(n => n.remove());  // TemplateStyles CSS would otherwise leak into heading text
    const secs = [...doc.querySelectorAll('section[data-mw-section-id]')];
    for (const sec of secs) {
      const h = headingOf(sec); if (!h) continue;
      const head = clean(h.textContent);
      if (SKIP.test(head)) continue;
      let anc = sec.parentNode, bad = false; while (anc && anc.tagName) { if (anc.tagName === 'SECTION') { const ah = headingOf(anc); if (ah && SKIP.test(clean(ah.textContent)) && !/^(history|overview|background|development)$/i.test(clean(ah.textContent))) { bad = true; break; } } anc = anc.parentNode; }
      if (bad) continue;
      const tbl = infoboxIn(sec), main = mainArticle(sec);
      const hy = years(head);
      const looksGen = /generation|\(\s*[A-Z0-9][^)]*\d{4}|^[A-Z]{1,3}\d{1,3}(\.\d)?\b|^[A-Z]\d{2,3}\b|^(Mk|Mark)\s?[IVX\d]+/i.test(head) || (hy && tbl);
      if (!looksGen) continue;
      if (!tbl && !main && !hy) continue;
      const g = { head, article, section: sec.getAttribute('data-mw-section-id'), anchor: h.getAttribute('id') || head.replace(/ /g, '_') };
      Object.assign(g, codeFromHeading(head));
      if (hy) g.headYears = hy;
      if (tbl) Object.assign(g, fromInfobox(tbl));
      if (!tbl && main) g.main = main;
      out.push(g);
    }
    // drop nested duplicates (an h3 inside an h2 generation that has no infobox of its own and no years)
    return finalize(out.filter(g => g.infobox || g.main || g.headYears));
  }
  function fromInfobox(tbl) {
    const { R, img, cap } = rowsOf(tbl);
    const g = { infobox: true };
    const my = R['model years'], pr = R['production'];
    if (my) { g.modelYearsText = pickNA(my); g.modelYears = years(g.modelYearsText); }
    if (pr) { g.productionText = clean(pr).split('\n')[0]; g.production = years(pr); }
    const code = R['model code'] || R['model codes'] || R['chassis code'] || R['chassis'];
    if (code) g.modelCode = clean(code).split('\n').join(', ').slice(0, 80);
    const take = (k, n) => R[k + '#lines'] && R[k + '#lines'].length ? R[k + '#lines'].slice(0, n || 12) : (R[k] ? clean(R[k]).split('\n').slice(0, n || 12) : null);
    g.body = take('body style'); g.layout = take('layout', 4); g.engine = take('engine', 16); g.motor = take('electric motor', 6); g.power = take('power output', 10);
    g.transmission = take('transmission', 10); g.battery = take('battery', 6); g.range = take('electric range', 6) || take('range', 6);
    g.wheelbase = take('wheelbase', 3); g.length = take('length', 3); g.width = take('width', 3); g.height = take('height', 3); g.weight = take('curb weight', 4) || take('kerb weight', 4);
    g.assembly = take('assembly', 8); g.designer = take('designer', 4); g.platform = take('platform', 3); g.predecessor = take('predecessor', 2); g.successor = take('successor', 2);
    Object.keys(g).forEach(k => g[k] == null && delete g[k]);
    g.engineCodes = engineCodes([].concat(g.engine || [], g.motor || []).join('\n'));
    if (img) { g.image = img; if (cap) g.caption = cap; }
    return g;
  }
  function finalize(gens) {
    gens.forEach((g, i) => {
      g.years = g.modelYears || g.production || g.headYears || null;
      g.yearsBasis = g.modelYears ? 'model years' : g.production ? 'production' : g.headYears ? 'heading' : null;
      if (!g.code && g.modelCode) g.code = g.modelCode.split(/[,/;]/)[0].replace(/\s*\(.*$/, '').trim() || null;
      if (g.code && g.code.length > 16) g.code = null;
      g.label = g.code ? g.code : g.ord ? ordinal(g.ord) + ' generation' : g.head;
      g.slug = (g.code || (g.ord ? 'gen' + g.ord : 'g' + (i + 1))).toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'g' + (i + 1);
    });
    // a generation whose end year isn't stated ends where the next one starts (marked as inferred)
    gens.forEach((g, i) => { if (g.years && !g.years[1] && i < gens.length - 1) { const nx = gens.slice(i + 1).find(x => x.years && x.years[0] > g.years[0]); if (nx) { g.years = [g.years[0], nx.years[0]]; g.endInferred = true; } } });
    // unique slugs
    const seen = {}; gens.forEach(g => { if (seen[g.slug]) g.slug += '-' + (++seen[g.slug]); else seen[g.slug] = 1; });
    return gens;
  }
  function ordinal(n) { return n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'); }
  // Lead infobox of a standalone generation article ("Honda Civic (tenth generation)")
  function parseLead(doc) {
    const sec = doc.querySelector('section[data-mw-section-id="0"]') || doc;
    const tbl = [...sec.querySelectorAll('table')].find(t => /infobox/.test(t.getAttribute('class') || ''));
    return tbl ? fromInfobox(tbl) : null;
  }
  // Commons file page (HTML of commons.wikimedia.org/wiki/File:…) → licence + author
  const FREE = /^(cc[ -]?by(-sa)?[ -]?\d(\.\d)?|cc0|cc[ -]?zero|public domain|pd|attribution|gfdl|fal|free art license)/i;
  function commonsMeta(doc) {
    const t = s => { const e = doc.querySelector(s); return e ? clean(e.textContent) : ''; };
    const lic = [...doc.querySelectorAll('.licensetpl_short')].map(e => clean(e.textContent)).filter(Boolean);
    const licUrl = (doc.querySelector('.licensetpl_link') || {}).textContent || '';
    let author = ''; const aut = doc.querySelector('#fileinfotpl_aut'); if (aut && aut.nextElementSibling) author = clean(aut.nextElementSibling.textContent).split('\n')[0];
    if (!author) author = t('.licensetpl_attr');
    const nonfree = /non-free|fair use/i.test(t('#mw-content-text').slice(0, 4000)) && !lic.length;
    const short = lic[0] || '';
    return { license: short, licenseUrl: clean(licUrl), author: author.slice(0, 120), free: !!short && FREE.test(short) && !nonfree };
  }
  function yearToGens(gens, y) {
    const hit = (gens || []).filter(g => g.years && y >= g.years[0] && y <= (g.years[1] || NOW + 1));
    if (hit.length <= 1) return hit;
    const my = hit.filter(g => g.yearsBasis === 'model years');
    return my.length ? my : hit;
  }
  const api = { parseGenerations, parseLead, commonsMeta, yearToGens, years, engineCodes, ordinal, FREE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root && root.D) root.D.wikigen = api;
})(typeof window !== 'undefined' ? window : globalThis);
