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
      checkDigitBad: codes.includes('1'), note: (x.ErrorText || '').replace(/^\d+ - /, ''), t: Date.now()
    };
  }

  const norm = s => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const MAKE_ALIAS = { mercedesamg: 'mercedesbenz', amg: 'mercedesbenz', mercedes: 'mercedesbenz', chevy: 'chevrolet', vw: 'volkswagen', landrover: 'landrover', rollsroyce: 'rollsroyce', mini: 'mini', alfa: 'alfaromeo' };
  const mk = s => { const n = norm(s); return MAKE_ALIAS[n] || n; };
  /* Compare what the owner entered with what NHTSA decoded. */
  function compare(c, d) {
    const f = D.st.factory(c);
    const out = { make: null, year: null, model: null };
    if (d.make && f.make) out.make = mk(d.make) === mk(f.make) || mk(d.make).includes(mk(f.make)) || mk(f.make).includes(mk(d.make));
    if (d.year && c.year) out.year = Math.abs(d.year - c.year) === 0;
    if (d.model && f.model) {
      const dm = norm([d.model, d.series, d.trim].join(' ')), fm = norm(f.model), toks = (f.model || '').toLowerCase().split(/[\s-]+/).map(norm).filter(t => t.length > 1);
      out.model = dm.includes(fm) || fm.includes(norm(d.model)) || toks.some(t => dm.includes(t));
    }
    const vals = Object.values(out).filter(v => v != null);
    out.result = !d.ok ? 'unknown' : vals.length && vals.every(Boolean) ? 'match' : vals.some(v => v === false) ? 'mismatch' : 'unknown';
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
    const c1 = owner ? '#3d8bff' : '#2f8cff', c2 = owner ? '#0a3fc9' : '#0b56e0';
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
    if (opt.icon) return '<span class="vbadge ic l' + lv + '" role="img" title="' + NAMES[lv] + '" aria-label="' + NAMES[lv] + '">' + sl + '</span>';
    return '<span class="vbadge l' + lv + '" title="' + NAMES[lv] + '">' + sl + '<b>' + NAMES[lv] + '</b></span>';
  }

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
      if (lv >= 2) { s2 = 'done'; b2 = '<p class="dim small">Registered to your DRIVE account. Nobody else can claim this VIN.</p>'; }
      else if (v && v.taken) { s2 = 'now'; b2 = '<p class="small" style="color:var(--amber)">This VIN is already registered to another DRIVE account.</p><p class="dim small">If the car is yours (you bought it, or someone entered your VIN), complete owner verification below. A reviewed owner verification takes over the VIN.</p>'; }
      else if (!v || v.match !== 'match') b2 = '<p class="dim small">Available once the VIN check matches your car.</p>';
      else if (!online) { s2 = 'now'; b2 = '<p class="dim small">Registering needs the DRIVE network. ' + netWhy() + '</p>'; }
      else { s2 = 'now'; b2 = '<p class="dim small">Locks this VIN to your account so nobody else can claim the same car, and shows your VIN Verified badge on your profile and on the map. DRIVE stores only a one-way fingerprint of the VIN, never the VIN itself.</p><button class="btn sm" id="vReg">' + D.ic('lock') + 'Lock VIN to my account</button>'; }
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
        const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Registering…';
        try { const hsh = await hash(c.vin), d = v.dec; const r = await D.net.rpc('vin_claim', { vhash: hsh, plabel: D.st.carName(c, true), pdecoded: { make: d.make, model: d.model, year: d.year, trim: d.trim, body: d.body } }); c.vinv.hash = hsh; if (r === 'taken') { c.vinv.taken = true; } else { c.vinv.claimed = true; c.vinv.taken = false; D.toast('VIN registered to you', 'lock'); } D.save(); api.refresh(); D.refreshTab(); }
        catch (er) { btn.disabled = false; btn.textContent = 'Register VIN'; D.toast(esc(er.message), 'warn'); }
      };
      if ($('#vStart')) $('#vStart').onclick = async e => {
        const btn = e.currentTarget; btn.disabled = true;
        try { const hsh = c.vinv.hash || await hash(c.vin); if (c.vinv.taken && !c.vinv.claimed) { const r = await D.net.rpc('vin_claim', { vhash: hsh, plabel: D.st.carName(c, true), pdecoded: null }); if (r !== 'ok') throw new Error('This VIN is registered to another account. Contact DRIVE support to dispute it.'); }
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
      '<p class="tiny dim3">Photos go to a private folder that only you and DRIVE reviewers can open. Cover anything personal you don\'t want seen.</p><button class="btn block" id="pGo"' + (v.pv && v.pc ? '' : ' disabled') + '>Submit for review</button>';
  }
  function bindProof(api, c) {
    const $ = s => api.body.querySelector(s); if (!$('#pGo')) return;
    const v = c.vinv;
    $('#pVin').onclick = () => D.ui.pickImage(1600, u => { v.pv = u; api.refresh(); }, true);
    $('#pCar').onclick = () => D.ui.pickImage(1600, u => { v.pc = u; api.refresh(); }, true);
    $('#pGo').onclick = async e => {
      const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Uploading…';
      try {
        const me = D.net.me, blob = async u => (await fetch(u)).blob();
        const p1 = me + '/' + v.vid + '-vin.jpg', p2 = me + '/' + v.vid + '-car.jpg';
        await D.net.upload('verify', p1, await blob(v.pv)); await D.net.upload('verify', p2, await blob(v.pc));
        await D.net.rpc('verify_submit', { vid: v.vid, vin_path: p1, car_path: p2 });
        v.status = 'pending'; delete v.pv; delete v.pc; D.save(); D.toast('Submitted for review', 'check'); api.refresh();
      } catch (er) { btn.disabled = false; btn.textContent = 'Submit for review'; D.toast(esc(er.message), 'warn'); }
    };
  }
  /* pull review results from the server */
  async function sync(loud) {
    if (!D.net.on()) return;
    try {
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
          try { await D.net.rpc('verify_review', { vid: id, approve: ap, note }); D.toast(ap ? 'Approved' : 'Rejected', 'check'); api.refresh(); } catch (e) { D.toast(esc(e.message), 'warn'); }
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
  D.verify = { seal, carFromVin, pickModel, applyVin, decode, compare, hash, level, badge, page, autoCheck, sync, adminPage, validFormat, mask, NAMES };
})(window.D);
