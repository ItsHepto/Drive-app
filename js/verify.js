/* DRIVE — VIN verification.
 * Level 1 · VIN checked     : NHTSA's public VIN decoder (vPIC) confirms the VIN exists and matches the make, model and year you entered.
 * Level 2 · VIN registered  : the DRIVE server has the VIN (as a one-way hash) on your account; one VIN can only belong to one account.
 * Level 3 · Verified owner  : a DRIVE admin reviewed photos of the VIN plate and the car with a one-time code. Shows access to the car,
 *                             not legal title; registration records aren't public.
 */
(function (D) {
  'use strict';
  const esc = s => D.esc(s);
  const VPIC = 'https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/';
  const validFormat = v => /^[A-HJ-NPR-Z0-9]{17}$/.test(v || '');
  /* ISO 3779 / 49 CFR 565 check digit (position 9). Mandatory for vehicles built for North America;
     many vehicles built for other markets don't use it. ok: true (valid) · false (fails, mandatory) · null (fails, not mandatory here) */
  const TRV = { A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9, S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9 }, WT = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
  function checkDigit(v) {
    v = (v || '').toUpperCase(); if (!validFormat(v)) return { ok: false, applicable: true, expected: null };
    let sum = 0; for (let i = 0; i < 17; i++) sum += (/\d/.test(v[i]) ? +v[i] : TRV[v[i]]) * WT[i];
    const exp = sum % 11 === 10 ? 'X' : String(sum % 11), na = /^[1-5]/.test(v);
    return { ok: exp === v[8] ? true : na ? false : null, applicable: na, expected: exp, region: region(v) };
  }
  function region(v) { const c = (v || '')[0]; return /[1-5]/.test(c) ? 'North America' : /[6-7]/.test(c) ? 'Oceania' : /[8-9]/.test(c) ? 'South America' : /[A-H]/.test(c) ? 'Africa' : /[J-R]/.test(c) ? 'Asia' : /[S-Z]/.test(c) ? 'Europe' : ''; }
  function yearCodes(v) { const yc = 'ABCDEFGHJKLMNPRSTVWXY123456789', i = yc.indexOf((v || '')[9]); return i < 0 ? [] : [1980 + i, 2010 + i].filter(y => y <= new Date().getFullYear() + 1); }

  async function decode(vin) {
    vin = (vin || '').toUpperCase().trim();
    if (!validFormat(vin)) throw new Error('That isn\'t a valid 17-character VIN');
    let r = null, err = null;
    for (let i = 0; i < 3; i++) {
      if (i) await new Promise(ok => setTimeout(ok, 1500 * i));
      try { r = await fetch(VPIC + encodeURIComponent(vin) + '?format=json'); err = null; if (r.ok || r.status < 500) break; }
      catch (e) { err = e; r = null; }
    }
    if (!r) throw new Error(D.net.sandboxed() ? 'The VIN service can\'t be reached inside this preview. Open DRIVE from its website to check a VIN.' : navigator.onLine === false ? 'You\'re offline. Connect to the internet to check a VIN.' : 'NHTSA\'s VIN service isn\'t responding right now. It\'s a US government service and goes down now and then. Try again in a few minutes.');
    if (r.status >= 500) throw new Error('NHTSA\'s VIN service is down right now (error ' + r.status + '). It\'s a US government service and goes down now and then. Try again in a few minutes.');
    if (!r.ok) throw new Error('NHTSA\'s VIN service returned an error (' + r.status + ')');
    const x = ((await r.json()).Results || [])[0] || {};
    const eng = [x.DisplacementL ? (+x.DisplacementL).toFixed(1) + ' L' : null, x.EngineConfiguration && x.EngineCylinders ? (x.EngineConfiguration[0] === 'V' ? 'V' : x.EngineConfiguration.startsWith('In-Line') ? 'I' : x.EngineConfiguration[0]) + x.EngineCylinders : (x.EngineCylinders ? x.EngineCylinders + ' cyl' : null), x.Turbo === 'Yes' ? 'turbo' : null, x.ElectrificationLevel || null].filter(Boolean).join(' ');
    const codes = String(x.ErrorCode || '').split(',').map(s => s.trim());
    return {
      vin, make: x.Make || null, model: x.Model || null, year: +x.ModelYear || null, trim: x.Trim || null, series: x.Series || null,
      body: x.BodyClass || null, engine: eng || null, hp: x.EngineHP ? Math.round(+x.EngineHP) : null, drive: x.DriveType || null,
      fuel: x.FuelTypePrimary || null, trans: x.TransmissionStyle || null, plant: [x.PlantCity, x.PlantCountry].filter(Boolean).map(s => s.toLowerCase().replace(/\b([a-z])/g, m => m.toUpperCase()).replace(/\(Usa\)/, '').replace(/United States/, 'USA').trim()).join(', ') || null,
      maker: x.Manufacturer || null, ok: codes.includes('0') || (!!x.Make && !!x.ModelYear && !codes.some(c => ['1', '5', '6', '7', '11', '400'].includes(c))),
      disp: +x.DisplacementL ? Math.round(+x.DisplacementL * 10) / 10 : null, cyl: +x.EngineCylinders || null, turbo: x.Turbo === 'Yes' ? true : null, sc: /supercharg/i.test(x.OtherEngineInfo || '') || null, elec: x.ElectrificationLevel || null, gears: +x.TransmissionSpeeds || null, doors: +x.Doors || null, engModel: x.EngineModel || null,
      checkDigitBad: codes.includes('1') && /^[1-5]/.test(vin), note: (x.ErrorText || '').replace(/^\d+ - /, ''), t: Date.now()
    };
  }

  const norm = s => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const MAKE_ALIAS = { mercedesamg: 'mercedesbenz', amg: 'mercedesbenz', mercedes: 'mercedesbenz', chevy: 'chevrolet', vw: 'volkswagen', landrover: 'landrover', rollsroyce: 'rollsroyce', mini: 'mini', alfa: 'alfaromeo' };
  const mk = s => { const n = norm(s); return MAKE_ALIAS[n] || n; };
  /* Compare what the owner entered with what NHTSA decoded. */
  function compare(c, d) {
    const f = D.st.factory(c);
    const out = { make: null, year: null, model: null, trim: null, engine: null, drive: null, fuel: null, issues: [] };
    if (d.make && f.make) out.make = mk(d.make) === mk(f.make) || mk(d.make).includes(mk(f.make)) || mk(f.make).includes(mk(d.make)) || (mk(f.make) === 'mercedesamg' && mk(d.make) === 'mercedesbenz');
    if (d.year && c.year) out.year = Math.abs(d.year - c.year) === 0;
    if (d.model && f.model) {
      const dm = norm([d.model, d.series, d.trim].join(' ')), fm = norm(f.model), toks = (f.model || '').toLowerCase().split(/[\s-]+/).map(norm).filter(t => t.length > 1);
      out.model = dm.includes(fm) || fm.includes(norm(d.model)) || toks.some(t => dm.includes(t));
    }
    // trim: only judged when the VIN actually encodes one
    const ct = c.cfg && c.cfg.trim || (D.st.carSpec(c) || {}).trim || (c.spec || {}).trim;
    if (d.trim && ct && !/^base$/i.test(ct)) { const a = norm(d.trim + ' ' + (d.series || '')), b = norm(ct); out.trim = a.includes(b) || b.includes(norm(d.trim)); }
    // other confidently decoded specifications must be consistent with the selected configuration
    if (d.disp && f.disp) { out.engine = Math.abs(d.disp - f.disp) < 0.16; if (!out.engine) out.issues.push('Engine size: VIN says ' + d.disp.toFixed(1) + ' L, your car is listed as ' + (+f.disp).toFixed(1) + ' L'); }
    if (out.engine !== false && d.cyl && f.cyl && d.cyl !== +f.cyl) { out.engine = false; out.issues.push('Cylinders: VIN says ' + d.cyl + ', listed as ' + f.cyl); }
    const dv = s => /4x4|4wd|four/i.test(s || '') ? '4' : /awd|all/i.test(s || '') ? '4' : /rwd|rear/i.test(s || '') ? 'R' : /fwd|front/i.test(s || '') ? 'F' : null;
    const a1 = dv(d.drive), a2 = dv(f.drive); if (a1 && a2) { out.drive = a1 === a2; if (!out.drive) out.issues.push('Drivetrain: VIN says ' + d.drive + ', listed as ' + f.drive); }
    if (d.fuel && f.fuel) { const e1 = /electric/i.test(d.fuel) && !/gasoline|diesel/i.test(d.fuel), e2 = f.fuel === 'Electric'; out.fuel = e1 === e2; if (!out.fuel) out.issues.push('Fuel: VIN says ' + d.fuel + ', listed as ' + f.fuel); }
    if (out.make === false) out.issues.unshift('Manufacturer: VIN says ' + d.make);
    if (out.model === false) out.issues.unshift('Model: VIN says ' + d.model);
    if (out.year === false) out.issues.unshift('Model year: VIN says ' + d.year);
    const core = [out.make, out.year, out.model].filter(v => v != null), extra = [out.engine, out.drive, out.fuel].filter(v => v != null);
    out.result = !d.ok || d.checkDigitBad ? 'unknown' : core.length >= 2 && core.every(Boolean) && extra.every(Boolean) ? 'match' : core.concat(extra).some(v => v === false) ? 'mismatch' : 'unknown';
    if (d.checkDigitBad) out.issues.unshift('The VIN\'s check digit doesn\'t compute, so it\'s probably mistyped');
    return out;
  }
  /* Which reference-database models fit a decoded VIN? Falls back to the VIN's own details for any other car. */
  function carFromVin(d) {
    const cands = (D.VEH || []).filter(v => d.year && v.yrs && d.year >= v.yrs[0] && d.year <= v.yrs[1]).filter(v => { const m = compare({ vid: v.id, year: d.year }, d); return m.result === 'match'; });
    const body = /pickup/i.test(d.body || '') ? 'truck' : /sport utility|suv|crossover/i.test(d.body || '') ? 'suv' : /coupe/i.test(d.body || '') ? 'coupe' : /convertible|cabriolet|roadster/i.test(d.body || '') ? 'roadster' : /wagon/i.test(d.body || '') ? 'wagon' : /hatch/i.test(d.body || '') ? 'hatch' : 'sedan';
    const tc = s => s ? s.toLowerCase().replace(/\b([a-z])/g, m => m.toUpperCase()).replace(/\bBmw\b/, 'BMW').replace(/\bGmc\b/, 'GMC') : s;
    const drive = /4x4|4wd|awd|all-wheel/i.test(d.drive || '') ? 'AWD' : /rwd|rear/i.test(d.drive || '') ? 'RWD' : /fwd|front/i.test(d.drive || '') ? 'FWD' : '';
    const fuel = /electric/i.test(d.fuel || '') ? 'Electric' : /diesel/i.test(d.fuel || '') ? 'Diesel' : 'Gasoline';
    const man = { year: d.year, spec: { make: tc(d.make), model: d.model, trim: d.trim || d.series || '', gen: '', engine: d.engine || '', hp: d.hp || null, tq: null, trans: '', drive, body, fuel, year: d.year, src: 'VIN (NHTSA)' } };
    return { cands, man };
  }
  async function hash(vin) {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('drive-vin:' + vin.toUpperCase()));
    return Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, '0')).join('');
  }

  /* ---- levels & badges ---- */
  function level(c) {
    const v = c && c.vinv; if (!v || !c.vin || v.vin !== c.vin) return 0;
    if (v.status === 'approved') return 3; if (v.claimed) return 2; if (v.match === 'match') return 1; return 0;
  }
  const NAMES = { 1: 'VIN Verified', 2: 'VIN Verified', 3: 'Owner Verified' };
  /* The VIN Verified seal: a scalloped blue badge. Compact = white check (for small sizes); full = shield, car, "VIN" and check. */
  let SCAL = null, uid = 0;
  function scallop() {
    if (SCAL) return SCAL;
    const pts = [];
    for (let i = 0; i < 144; i++) { const a = i / 144 * Math.PI * 2, r = 46 + 3.2 * Math.cos(a * 12); pts.push((50 + r * Math.sin(a)).toFixed(2) + ' ' + (50 - r * Math.cos(a)).toFixed(2)); }
    return SCAL = 'M' + pts.join('L') + 'Z';
  }
  function seal(opt) {
    opt = opt || {}; const g = 'vsg' + (++uid), owner = opt.owner;
    const c1 = owner ? '#ffd35c' : '#2f8cff', c2 = owner ? '#c98a00' : '#0b56e0';
    let h = '<svg class="vseal' + (opt.full ? ' full' : '') + '" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="' + g + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + c1 + '"/><stop offset="1" stop-color="' + c2 + '"/></linearGradient></defs>';
    h += '<path d="' + scallop() + '" fill="url(#' + g + ')"/>';
    if (opt.full) {
      h += '<path d="M50 18.5 L74 28 V50 C74 66 63.5 76.5 50 82.5 C36.5 76.5 26 66 26 50 V28 Z" fill="none" stroke="#fff" stroke-width="3.4" stroke-linejoin="round"/>';
      h += '<path d="M38.5 44.5 L41.3 37.6 C41.9 36.2 43 35.4 44.5 35.4 H55.5 C57 35.4 58.1 36.2 58.7 37.6 L61.5 44.5 H63 C63.9 44.5 64.4 45.1 64.2 45.9 L63.9 46.5 H62.2 C62.9 47.3 63.2 48.2 63.2 49.4 V53.6 C63.2 54.3 62.7 54.8 62 54.8 H59.6 C58.9 54.8 58.4 54.3 58.4 53.6 V52.6 H41.6 V53.6 C41.6 54.3 41.1 54.8 40.4 54.8 H38 C37.3 54.8 36.8 54.3 36.8 53.6 V49.4 C36.8 48.2 37.1 47.3 37.8 46.5 H36.1 L35.8 45.9 C35.6 45.1 36.1 44.5 37 44.5 Z" fill="#fff"/><path d="M42.6 43.6 L44.4 38.9 C44.6 38.4 45 38.1 45.6 38.1 H54.4 C55 38.1 55.4 38.4 55.6 38.9 L57.4 43.6 Z" fill="' + c2 + '"/><ellipse cx="41.4" cy="48.6" rx="2.2" ry="1.3" fill="' + c2 + '"/><ellipse cx="58.6" cy="48.6" rx="2.2" ry="1.3" fill="' + c2 + '"/>';
      h += '<text x="50" y="67.5" text-anchor="middle" font-family="-apple-system,BlinkMacSystemFont,Helvetica,Arial,sans-serif" font-weight="800" font-size="12.5" fill="#fff" letter-spacing=".3">VIN</text>';
      h += '<path d="M44.2 72.6 L48.2 76.4 L56 68.8" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>';
    } else h += '<path d="M31 51.5 L44 64 L70 37.5" fill="none" stroke="#fff" stroke-width="9.5" stroke-linecap="round" stroke-linejoin="round"/>';
    return h + '</svg>';
  }
  function badge(lv, opt) {
    if (!lv) return '';
    opt = opt || {};
    const sl = seal({ owner: lv === 3 });
    const tap = opt.tap ? ' data-vx="' + lv + '" tabindex="0"' : '';
    if (opt.icon) return '<span class="vbadge ic l' + lv + '" role="' + (opt.tap ? 'button' : 'img') + '" title="' + NAMES[lv] + '" aria-label="' + NAMES[lv] + '"' + tap + '>' + sl + '</span>';
    return '<span class="vbadge l' + lv + '" title="' + NAMES[lv] + '"' + tap + (opt.tap ? ' role="button"' : '') + '>' + sl + '<b>' + NAMES[lv] + '</b></span>';
  }
  /* What a badge on someone else's car means — exactly what was checked, and what wasn't. */
  function explain(lv) {
    const Y = t => '<div class="li"><div class="vck ok">' + D.ic('check') + '</div><div class="grow small">' + t + '</div></div>';
    const N = t => '<div class="li"><div class="vck no">–</div><div class="grow small dim">' + t + '</div></div>';
    let h = '<div style="text-align:center;margin:4px 0 14px">' + (lv ? '<div class="vseal-xl">' + seal({ owner: lv === 3, full: true }) + '</div><h3 style="margin:8px 0 2px">' + esc(NAMES[lv]) + '</h3>' : '<h3 style="margin:8px 0 2px">Unverified</h3>') + '</div><div class="list">';
    if (!lv) h += N('No VIN has been checked for this car. The make, model and year are as the driver entered them.');
    if (lv >= 2) h += Y('The VIN has a valid structure (17 characters, no I, O or Q; check digit valid for North American VINs).') + Y('DRIVE\'s server decoded the VIN with NHTSA\'s public vPIC decoder.') + Y('The decoded make, model and model year match the car shown.') + Y('This VIN is held by one DRIVE account (which can share the car with family members).');
    if (lv === 1) h += Y('The VIN was checked on the owner\'s phone against NHTSA\'s decoder.') + N('Not yet confirmed by DRIVE\'s server.');
    if (lv === 3) h += Y('A DRIVE reviewer compared photos of the VIN plate and the car (and a registration document, if provided) with this account.');
    if (lv && lv < 3) h += N('Ownership isn\'t verified. A valid VIN alone doesn\'t prove who owns the car.');
    h += N('Trim, options and modifications aren\'t verified unless the VIN encodes them.') + '</div>';
    if (lv) h += '<p class="tiny dim3" style="margin:12px 2px 0">' + (lv === 3 ? 'Owner verification is a human review, not a check of legal title or registration records.' : 'NHTSA data covers vehicles made for the US market best.') + ' The VIN itself is never shown to other drivers.' + '</p>';
    D.sheet({ title: 'Verification', html: h });
  }
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-vx]'); if (!b) return; e.preventDefault(); e.stopPropagation(); explain(+b.dataset.vx); }, true);

  /* ---- background check when a VIN is entered ---- */
  async function autoCheck(c, quiet) {
    if (!c || !validFormat(c.vin)) return;
    if (c.vinv && c.vinv.vin === c.vin && c.vinv.dec) return;
    try {
      const d = await decode(c.vin), m = compare(c, d);
      c.vinv = { vin: c.vin, dec: d, cmp: m, match: m.result, t: Date.now() }; D.save();
      if (!quiet) D.toast(m.result === 'match' ? 'VIN checked · matches your ' + esc(D.st.carName(c, true)) : m.result === 'mismatch' ? 'VIN decoded, but it doesn\'t match the car you entered' : 'VIN saved · NHTSA has limited data for it', m.result === 'match' ? 'check' : 'info');
      D.refreshTab();
    } catch (e) { if (!quiet) D.toast(esc(e.message), 'warn'); }
  }

  /* ---- verification page ---- */
  function page(c) {
    D.ui.push({ title: 'Verification', render: api => {
      const S = D.S; c = S.cars.find(x => x.id === c.id) || c;
      const lv = level(c), v = c.vinv && c.vinv.vin === c.vin ? c.vinv : null, net = D.net, online = net.on();
      const step = (n, title, state, body) => '<div class="vstep ' + state + '"><div class="vn">' + (state === 'done' ? D.ic('check') : n) + '</div><div class="grow"><h3>' + title + '</h3>' + body + '</div></div>';
      let h = '<div class="wrapx" style="padding-top:6px">';
      h += '<div class="vhead">' + D.ui.carImg({ car: c }) + '<div class="grow"><div class="dim small">' + esc(c.year || '') + '</div><h2 style="margin:2px 0 6px">' + esc(D.st.carName(c, true).replace(/^\d{4}\s/, '')) + '</h2>' + (lv ? badge(lv) : '<span class="dim small">Not verified</span>') + '</div>' + (lv ? '<div class="vbig">' + seal({ full: true, owner: lv === 3 }) + '</div>' : '') + '</div>';

      // Step 1 — VIN check
      let b1;
      if (!c.vin) b1 = '<p class="dim small">Add the 17-character VIN. It\'s on the driver-side door jamb sticker, at the base of the windshield, and on your registration and insurance card.</p><button class="btn sm" id="vAdd">' + D.ic('edit') + 'Enter VIN</button>';
      else if (!v || !v.dec) b1 = '<p class="dim small">VIN ' + esc(mask(c.vin)) + ' · not checked yet.</p><button class="btn sm" id="vDec">' + D.ic('search') + 'Check with NHTSA</button><div id="vDecR"></div>';
      else {
        const d = v.dec, m = v.cmp || {};
        const ck = (ok, txt) => '<span class="vck ' + (ok === true ? 'y' : ok === false ? 'n' : 'u') + '">' + D.ic(ok === true ? 'check' : ok === false ? 'x' : 'info') + esc(txt) + '</span>';
        b1 = '<p class="dim small" style="margin-bottom:8px">' + (v.match === 'match' ? 'NHTSA\'s decoder confirms this VIN is a ' : v.match === 'mismatch' ? 'NHTSA decoded this VIN as a ' : 'NHTSA returned partial data: ') + '<b style="color:var(--ink)">' + esc([d.year, d.make, d.model, d.trim || d.series].filter(Boolean).join(' ')) + '</b>.</p>' +
          '<div class="vcks">' + ck(m.make, 'Make') + ck(m.model, 'Model') + ck(m.year, 'Year') + '</div>' +
          '<div class="list" style="margin-top:12px">' + [['Body', d.body], ['Engine', d.engine], ['Drive', d.drive], ['Fuel', d.fuel], ['Built', d.plant]].filter(x => x[1]).map(x => '<div class="li"><div class="grow dim">' + x[0] + '</div><div class="v" style="color:var(--ink)">' + esc(x[1]) + '</div></div>').join('') + '</div>' +
          (v.match === 'mismatch' ? '<p class="small" style="color:var(--amber);margin:10px 0 8px">This VIN belongs to a different car than the one in your garage. If the VIN is right, update the car to match it. Otherwise fix the VIN.</p><button class="btn sm" id="vFix">' + D.ic('vcheck') + 'Match my car to this VIN</button>' : '') +
          (!d.ok && d.note ? '<p class="tiny dim3" style="margin:8px 0 0">NHTSA: ' + esc(d.note) + '</p>' : '') +
          '<p class="tiny dim3" style="margin:8px 0 0">Source: NHTSA vPIC, checked ' + esc(D.f2.dayS(d.t)) + '. Coverage is best for cars sold in the US.</p><button class="lnk" id="vRe" style="margin-top:6px">Check again</button>';
      }
      h += step(1, 'VIN Verified badge', v && v.match === 'match' ? 'done' : 'now', b1);

      // Step 2 — register
      let b2, s2 = 'todo';
      if (v && v.revoked) { s2 = 'now'; b2 = '<p class="small" style="color:var(--amber)">DRIVE removed this VIN verification' + (v.revoked !== true ? ': ' + esc(v.revoked) : '') + '.</p><button class="btn sm" id="vReg">Check again</button>'; }
      else if (lv >= 2) { s2 = 'done'; b2 = '<p class="dim small">DRIVE\'s server decoded this VIN with NHTSA, confirmed it matches your car and locked it to your account. Other drivers see the badge, never the VIN.</p><div class="row" style="gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn sm ghost" id="vShare">' + D.ic('user') + 'Share with family</button><button class="btn sm ghost" id="vRel">Release VIN</button></div><div id="vMem" style="margin-top:8px"></div><div id="vTr"></div>'; }
      else if (v && v.taken) { s2 = 'now'; b2 = '<p class="small" style="color:var(--amber)">This VIN is already verified by another DRIVE account.</p><p class="dim small">If you now own the car (you bought it, or someone else entered your VIN), ask the current holder to transfer it. If they don\'t answer, DRIVE can review a dispute.</p>' + (v.transfer ? '<p class="dim small">Transfer request ' + esc(v.transfer) + '.</p>' : '<button class="btn sm" id="vTrReq">Request transfer</button>'); }
      else if (!v || v.match !== 'match') b2 = '<p class="dim small">Available once the VIN check matches your car.</p>';
      else if (!online) { s2 = 'now'; b2 = '<p class="dim small">Server verification needs the DRIVE network. ' + netWhy() + '</p><p class="tiny dim3">Until then the check above was done on this phone only, so other drivers don\'t see a badge.</p>'; }
      else { s2 = 'now'; b2 = '<p class="dim small">DRIVE\'s server checks the VIN itself with NHTSA and locks it to your account, so nobody else can claim the same car. Then other drivers see your badge. DRIVE stores only a keyed fingerprint and the last 4 characters, never the full VIN.</p><button class="btn sm" id="vReg">' + D.ic('lock') + 'Verify on DRIVE\'s server</button>'; }
      h += step(2, 'Show it to other drivers', s2, b2);

      // Step 3 — owner verification
      let b3, s3 = 'todo';
      if (lv === 3) { s3 = 'done'; b3 = '<p class="dim small">Reviewed and approved' + (v.reviewed ? ' ' + esc(D.f2.dayS(v.reviewed)) : '') + '. Your profile and map marker show the Verified owner seal.</p>'; }
      else if (v && v.status === 'pending') { s3 = 'now'; b3 = '<p class="dim small">Photos submitted. A DRIVE admin will review them. Code on your photos: <b style="color:var(--ink)">' + esc(v.code) + '</b></p><button class="lnk" id="vSync">Refresh status</button>'; }
      else if (v && v.status === 'rejected') { s3 = 'now'; b3 = '<p class="small" style="color:var(--amber)">Not approved' + (v.note ? ': ' + esc(v.note) : '') + '</p><button class="btn sm" id="vStart">Try again</button>'; }
      else if (lv < 2 && !(v && v.taken)) b3 = '<p class="dim small">Available after the VIN is registered.</p>';
      else if (!online) { s3 = 'now'; b3 = '<p class="dim small">Needs the DRIVE network. ' + netWhy() + '</p>'; }
      else if (v && v.code && v.vid) { s3 = 'now'; b3 = proofForm(v); }
      else { s3 = 'now'; b3 = '<p class="dim small">Prove the car is in your hands: DRIVE gives you a one-time code, you photograph it next to the VIN plate and next to the car, and a person reviews it.</p><button class="btn sm" id="vStart">' + D.ic('seal') + 'Start owner verification</button>'; }
      h += step(3, 'Owner Verified (optional)', s3, b3);

      h += '<div class="note" style="margin:18px 0 30px">' + D.ic('info') + '<span><b>What the badges prove.</b> VIN Verified: the VIN is a real, valid VIN and it decodes to the car you listed. Once it\'s locked to your account, nobody else on DRIVE can claim the same VIN, and other drivers see your badge. Owner Verified: a reviewer also saw the car and its VIN plate with your one-time code. None of these is a title or registration check; those records aren\'t public. Your full VIN is never shown to other people.</span></div></div>';
      api.body.innerHTML = h;
      const $ = s => api.body.querySelector(s);
      if ($('#vAdd')) $('#vAdd').onclick = () => { api.close(); D.garage.editCar(c); };
      const doDecode = async btn => { btn.disabled = true; btn.innerHTML = 'Checking…'; try { const d = await decode(c.vin), m = compare(c, d); c.vinv = Object.assign({}, c.vinv && c.vinv.vin === c.vin ? c.vinv : {}, { vin: c.vin, dec: d, cmp: m, match: m.result, t: Date.now() }); D.save(); api.refresh(); D.refreshTab(); } catch (e) { btn.disabled = false; btn.innerHTML = 'Check with NHTSA'; const r = $('#vDecR'); if (r) r.innerHTML = '<p class="small" style="color:var(--amber);margin:8px 0 0">' + esc(e.message) + '</p>'; else D.toast(esc(e.message), 'warn'); } };
      if ($('#vDec')) $('#vDec').onclick = e => doDecode(e.currentTarget);
      if ($('#vRe')) $('#vRe').onclick = e => doDecode(e.currentTarget);
      if ($('#vFix')) $('#vFix').onclick = () => { const o = carFromVin(v.dec); pickModel(o, (vid, man) => { applyVin(c, v.dec, vid, man); api.refresh(); D.refreshTab(); D.toast('VIN Verified', 'vcheck'); }); };
      if ($('#vReg')) $('#vReg').onclick = async e => {
        const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Checking with NHTSA…';
        try {
          const f = D.st.factory(c), r = await D.net.rpc('vin_register', { pvin: c.vin, pmake: f.make || '', pmodel: (c.cfg && c.cfg.famName) || f.model || '', pyear: +c.year || null, plabel: D.st.carName(c, true) });
          delete c.vinv.revoked;
          if (r.status === 'ok') { Object.assign(c.vinv, { hash: r.hash, claimed: true, taken: false, server: Date.now() }); D.toast('VIN Verified by DRIVE', 'vcheck'); }
          else if (r.status === 'taken') { Object.assign(c.vinv, { hash: r.hash, taken: true, claimed: false }); }
          else { c.vinv.claimed = false; D.toast(esc(r.status === 'mismatch' ? 'The server\'s check doesn\'t match: ' + (r.issues || []).join('; ') : r.why || 'Not verified'), 'warn', { ms: 5000 }); }
          D.save(); api.refresh(); D.refreshTab(); if (D.net.syncProfile) D.net.syncProfile().catch(() => { });
        } catch (er) { btn.disabled = false; btn.textContent = 'Try again'; D.toast(esc(er.message), 'warn'); }
      };
      if ($('#vTrReq')) $('#vTrReq').onclick = async e => {
        e.currentTarget.disabled = true;
        try { const r = await D.net.rpc('vin_transfer_request', { pvin: c.vin, plabel: D.st.carName(c, true) }); if (r === 'free') { c.vinv.taken = false; } else c.vinv.transfer = 'sent · waiting for the current holder'; D.save(); api.refresh(); }
        catch (er) { D.toast(esc(er.message), 'warn'); api.refresh(); }
      };
      if ($('#vRel')) $('#vRel').onclick = async () => {
        if (!confirm('Release this VIN? Your badge for this car is removed and someone else could verify it.')) return;
        try { await D.net.rpc('vin_release', { vhash: c.vinv.hash }); c.vinv.claimed = false; D.save(); api.refresh(); D.refreshTab(); } catch (er) { D.toast(esc(er.message), 'warn'); }
      };
      if ($('#vShare')) $('#vShare').onclick = () => {
        const sh = D.sheet({ title: 'Share with family', html: '<p class="dim small" style="margin-top:0">People you add can show the VIN Verified badge for this car on their own profile (shared car). They never see the VIN. Up to 6 people.</p><div class="field"><label>Their DRIVE username</label><input class="inp" id="shH" autocapitalize="none" autocomplete="off" placeholder="username"></div><button class="btn block" id="shGo">Add</button>' });
        sh.body.querySelector('#shGo').onclick = async () => { const h = sh.body.querySelector('#shH').value.trim().replace(/^@/, ''); if (!h) return; try { const r = await D.net.rpc('vin_share', { vhash: c.vinv.hash, phandle: h }); if (r === 'nouser') return D.toast('No DRIVE user called @' + esc(h), 'warn'); if (r === 'self') return D.toast('That\'s you', 'info'); sh.close(); D.toast('Shared with @' + esc(h), 'check'); api.refresh(); } catch (er) { D.toast(esc(er.message), 'warn'); } };
      };
      if ($('#vMem') && online) D.net.rpc('vin_members_of', { vhash: c.vinv.hash }).then(L => { const el = $('#vMem'); if (!el || !L || !L.length) return; el.innerHTML = '<div class="list">' + L.map(m => '<div class="li"><div class="grow small">@' + esc(m.handle) + '</div><button class="lnk" data-un="' + esc(m.user_id) + '">Remove</button></div>').join('') + '</div>'; el.querySelectorAll('[data-un]').forEach(b => b.onclick = async () => { await D.net.rpc('vin_unshare', { vhash: c.vinv.hash, puser: b.dataset.un }).catch(er => D.toast(esc(er.message), 'warn')); api.refresh(); }); }).catch(() => { });
      if ($('#vTr') && online) D.net.rpc('vin_transfers_mine').then(L => { const el = $('#vTr'); const P = (L || []).filter(t => t.incoming && t.status === 'pending'); if (!el || !P.length) return; el.innerHTML = P.map(t => '<div class="note warn" style="margin-top:10px">' + D.ic('info') + '<span>@' + esc(t.other_handle) + ' says they now own this car' + (t.car_label ? ' (' + esc(t.car_label) + ')' : '') + ' and asked for the VIN. <button class="lnk" data-ta="' + esc(t.id) + '">Transfer</button> · <button class="lnk" data-td="' + esc(t.id) + '">Decline</button></span></div>').join(''); el.querySelectorAll('[data-ta],[data-td]').forEach(b => b.onclick = async () => { const ok = !!b.dataset.ta; if (ok && !confirm('Transfer this VIN? Your badge for this car ends.')) return; try { await D.net.rpc('vin_transfer_answer', { tid: b.dataset.ta || b.dataset.td, accept: ok }); if (ok) c.vinv.claimed = false; D.save(); api.refresh(); D.refreshTab(); } catch (er) { D.toast(esc(er.message), 'warn'); } }); }).catch(() => { });
      if ($('#vStart')) $('#vStart').onclick = async e => {
        const btn = e.currentTarget; btn.disabled = true;
        try { const hsh = c.vinv.hash; if (!c.vinv.claimed || !hsh) throw new Error('Verify the VIN on DRIVE\'s server first.');
          const row = await D.net.rpc('verify_start', { vhash: hsh, plabel: D.st.carName(c, true) }); const r0 = Array.isArray(row) ? row[0] : row; Object.assign(c.vinv, { hash: hsh, vid: r0.id, code: r0.code, status: 'started' }); D.save(); api.refresh(); }
        catch (er) { btn.disabled = false; D.toast(esc(er.message), 'warn'); }
      };
      if ($('#vSync')) $('#vSync').onclick = () => sync(true).then(() => api.refresh());
      bindProof(api, c);
    } });
  }
  const mask = vin => vin ? vin.slice(0, 3) + '••••••••' + vin.slice(-6) : '';
  function netWhy() {
    const s = D.net.status;
    if (s === 'demo') return 'Turn off demo data to use it.';
    if (s === 'unconfigured') return 'The DRIVE server isn\'t set up yet (see Profile → DRIVE network).';
    if (s === 'sandbox') return 'It isn\'t available inside this preview; open DRIVE from its website.';
    if (s === 'signedout') return '<button class="lnk" data-act="netJoin">Join the DRIVE network</button> first.';
    return esc(D.net.err || 'It isn\'t connected right now.');
  }
  function proofForm(v) {
    return '<div class="vcode">' + esc(v.code) + '</div><p class="dim small">Write this code on paper. Then take two photos:</p>' +
      '<div class="vph"><button class="vshot" id="pVin">' + (v.pv ? '<img src="' + v.pv + '" alt="">' : D.ic('camera') + '<b>VIN plate</b><span>Door-jamb sticker or windshield VIN, with the paper in the shot</span>') + '</button>' +
      '<button class="vshot" id="pCar">' + (v.pc ? '<img src="' + v.pc + '" alt="">' : D.ic('camera') + '<b>Your car</b><span>The whole car, with the paper on the dash or held next to it</span>') + '</button></div>' +
      '<button class="vshot wide" id="pDoc">' + (v.pd ? '<img src="' + v.pd + '" alt="">' : D.ic('doc') + '<b>Registration document (optional)</b><span>Shows your name with this car. Cover your address and ID numbers; the reviewer only needs the name, VIN and vehicle.</span>') + '</button>' +
      '<p class="tiny dim3">Photos go to a private folder that only you and DRIVE reviewers can open, and are deleted as soon as the review is decided. Cover anything personal you don\'t want seen.</p><button class="btn block" id="pGo"' + (v.pv && v.pc ? '' : ' disabled') + '>Submit for review</button>';
  }
  function bindProof(api, c) {
    const $ = s => api.body.querySelector(s); if (!$('#pGo')) return;
    const v = c.vinv;
    $('#pVin').onclick = () => D.ui.pickImage(1600, u => { v.pv = u; api.refresh(); }, true);
    $('#pCar').onclick = () => D.ui.pickImage(1600, u => { v.pc = u; api.refresh(); }, true);
    $('#pDoc').onclick = () => D.ui.pickImage(1600, u => { v.pd = u; api.refresh(); }, true);
    $('#pGo').onclick = async e => {
      const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Uploading…';
      try {
        const me = D.net.me, blob = async u => (await fetch(u)).blob();
        const p1 = me + '/' + v.vid + '-vin.jpg', p2 = me + '/' + v.vid + '-car.jpg';
        await D.net.upload('verify', p1, await blob(v.pv)); await D.net.upload('verify', p2, await blob(v.pc));
        let p3 = null; if (v.pd) { p3 = me + '/' + v.vid + '-doc.jpg'; await D.net.upload('verify', p3, await blob(v.pd)); }
        await D.net.rpc('verify_submit', { vid: v.vid, vin_path: p1, car_path: p2, doc_path: p3 });
        v.status = 'pending'; delete v.pv; delete v.pc; delete v.pd; D.save(); D.toast('Submitted for review', 'check'); api.refresh();
      } catch (er) { btn.disabled = false; btn.textContent = 'Submit for review'; D.toast(esc(er.message), 'warn'); }
    };
  }
  /* pull review results from the server */
  async function sync(loud) {
    if (!D.net.on()) return;
    try {
      const mine = await D.net.rpc('vin_mine').catch(() => null);
      if (mine) D.S.cars.forEach(c => { const v = c.vinv; if (!v || !v.claimed || !v.hash) return; const r = mine.find(x => x.vin_hash === v.hash); if (!r) { v.claimed = false; v.revoked = 'not on the server (verify again)'; } else if (r.revoked_at) { v.claimed = false; v.revoked = r.revoke_note || true; } });
      const rows = await D.net.rpc('my_verifications');
      (rows || []).forEach(r => D.S.cars.forEach(c => { const v = c.vinv; if (v && v.vid === r.id && v.status !== r.status) { v.status = r.status; v.note = r.review_note; v.reviewed = r.reviewed_at ? Date.parse(r.reviewed_at) : null; if (r.status === 'approved') D.toast('Owner verification approved · ' + esc(D.st.carName(c, true)), 'seal'); } }));
      D.save(); D.refreshTab();
    } catch (e) { if (loud) D.toast(esc(e.message), 'warn'); }
  }

  /* ---- admin review queue ---- */
  function adminPage() {
    D.ui.push({ title: 'Verification reviews', render: async api => {
      api.body.innerHTML = '<div class="wrapx"><p class="dim">Loading…</p></div>';
      try {
        const q = await D.net.rpc('verify_queue');
        if (!q.length) { api.body.innerHTML = '<div class="wrapx"><div class="empty">' + D.ic('seal') + '<h3>Nothing waiting</h3><p>New owner verifications appear here.</p></div></div>'; return; }
        const items = await Promise.all(q.map(async r => Object.assign(r, { u1: await D.net.signedUrl('verify', r.vin_photo).catch(() => null), u2: await D.net.signedUrl('verify', r.car_photo).catch(() => null), who: await D.net.getProfile(r.user_id).catch(() => null) })));
        api.body.innerHTML = '<div class="wrapx">' + items.map(r => '<div class="card" style="margin-bottom:14px;padding:14px"><div class="row sb"><b>' + esc(r.car_label || 'Car') + '</b><span class="vcode sm">' + esc(r.code) + '</span></div><div class="dim small" style="margin:4px 0 10px">' + esc((r.who ? '@' + r.who.handle + ' · ' : '') + D.f2.dayS(Date.parse(r.created_at))) + '</div><div class="vph">' + [r.u1, r.u2].map(u => u ? '<a href="' + esc(u) + '" target="_blank" rel="noopener" class="vshot"><img src="' + esc(u) + '" alt=""></a>' : '<div class="vshot">Photo missing</div>').join('') + '</div><p class="tiny dim3">Approve only if the code ' + esc(r.code) + ' is readable in both photos, the VIN plate is legible, and the car matches “' + esc(r.car_label || '') + '”.</p><div class="g2"><button class="btn sm line" data-rj="' + r.id + '">Reject</button><button class="btn sm" data-ap="' + r.id + '">Approve</button></div></div>').join('') + '</div>';
        api.body.querySelectorAll('[data-ap],[data-rj]').forEach(b => b.onclick = async () => {
          const ap = !!b.dataset.ap, id = b.dataset.ap || b.dataset.rj;
          const note = ap ? '' : (prompt('Reason (shown to the driver)', 'Code or VIN not readable') || '');
          try { const paths = await D.net.rpc('verify_review', { vid: id, approve: ap, note }); await D.net.removeFiles('verify', paths || []).catch(() => D.toast('Decision saved, but the photos couldn\'t be deleted. Try again from storage.', 'warn')); D.toast(ap ? 'Approved · photos deleted' : 'Rejected · photos deleted', 'check'); api.refresh(); } catch (e) { D.toast(esc(e.message), 'warn'); }
        });
      } catch (e) { api.body.innerHTML = '<div class="wrapx"><p class="dim">' + esc(e.message) + '</p></div>'; }
    } });
  }

  function applyVin(c, d, vid, man) {
    if (vid) { c.vid = vid; c.spec = null; } else { c.vid = null; c.spec = man.spec; }
    c.year = d.year || c.year; const m = compare(c, d);
    c.vinv = Object.assign({}, c.vinv && c.vinv.vin === c.vin ? c.vinv : {}, { vin: c.vin, dec: d, cmp: m, match: m.result, t: Date.now() }); D.save();
    if (D.net.on() && c.id === D.S.active) D.net.syncProfile().catch(() => { });
  }
  /* If several reference models fit the VIN (e.g. trims), let the owner choose; otherwise use the VIN's own details. */
  function pickModel(o, cb) {
    if (!o.cands.length) { cb(null, o.man); return; }
    const s = D.sheet({ title: 'Which one is yours?', html: '<p class="dim small" style="margin-top:0">The VIN says ' + esc([o.man.year, o.man.spec.make, o.man.spec.model].join(' ')) + '. Pick the version you have.</p>' + o.cands.map(v => '<button class="vpick" data-v="' + v.id + '">' + D.ui.carImg({ vid: v.id, cls: 'thumb' }) + '<div class="grow"><div style="font-weight:650">' + esc(v.make + ' ' + v.model) + '</div><div class="small dim">' + esc([v.trim !== 'Base' ? v.trim : null, v.gen].filter(Boolean).join(' · ')) + '</div></div></button>').join('') + '<button class="btn line block" id="pmN" style="margin-top:10px">None of these · use the VIN details</button>' });
    s.body.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { s.close(); cb(b.dataset.v, null); });
    s.body.querySelector('#pmN').onclick = () => { s.close(); cb(null, o.man); };
  }
  D.verify = { explain, checkDigit, region, yearCodes, seal, carFromVin, pickModel, applyVin, decode, compare, hash, level, badge, page, autoCheck, sync, adminPage, validFormat, mask, NAMES };
})(window.D);
