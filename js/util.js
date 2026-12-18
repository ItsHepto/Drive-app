/* DRIVE — core utilities, persistence, UI primitives */
window.D = window.D || {};
(function (D) {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  const dayKey = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  function weekKey(d = new Date()) { const t = new Date(d.getFullYear(), d.getMonth(), d.getDate()); const day = (t.getDay() + 6) % 7; t.setDate(t.getDate() - day); return 'W' + dayKey(t); }
  const monthKey = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');

  /* units */
  const fmt = {
    n: (v, d = 0) => v == null || isNaN(v) ? '—' : Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }),
    money: v => v == null ? '—' : '$' + (v >= 1e6 ? (v / 1e6).toFixed(v >= 1e7 ? 1 : 2).replace(/\.0+$/, '') + 'M' : Math.round(v).toLocaleString('en-US')),
    dist(m, d) { const u = D.S && D.S.settings.units === 'metric'; const v = u ? m / 1000 : m / 1609.344; return fmt.n(v, d == null ? (v < 10 ? 1 : 0) : d); },
    du: () => D.S && D.S.settings.units === 'metric' ? 'km' : 'mi',
    spd(ms) { return D.S && D.S.settings.units === 'metric' ? ms * 3.6 : ms * 2.23694; },
    su: () => D.S && D.S.settings.units === 'metric' ? 'km/h' : 'mph',
    time(s) { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60; return h ? h + ':' + String(m).padStart(2, '0') + ':' + String(ss).padStart(2, '0') : m + ':' + String(ss).padStart(2, '0'); },
    ago(t) { const s = (Date.now() - t) / 1000; if (s < 60) return 'now'; if (s < 3600) return Math.floor(s / 60) + 'm'; if (s < 86400) return Math.floor(s / 3600) + 'h'; if (s < 604800) return Math.floor(s / 86400) + 'd'; return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); },
    date: t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    // unit preferences: 'auto' follows the distance setting (imperial → hp, lb-ft, lb, mpg · metric → PS, Nm, kg, L/100 km)
    up(k) { const s = D.S && D.S.settings || {}, m = s.units === 'metric', v = s[k] || 'auto'; return v !== 'auto' ? v : { powerU: m ? 'PS' : 'hp', torqueU: m ? 'Nm' : 'lb-ft', weightU: m ? 'kg' : 'lb', econU: m ? 'L/100 km' : 'mpg' }[k]; },
    power(hp) { if (hp == null) return '—'; const u = fmt.up('powerU'); return u === 'kW' ? fmt.n(hp * 0.7457) + ' kW' : u === 'PS' ? fmt.n(hp * 1.01387) + ' PS' : fmt.n(hp) + ' hp'; },
    torque(lbft) { if (lbft == null) return '—'; return fmt.up('torqueU') === 'Nm' ? fmt.n(lbft * 1.35582) + ' Nm' : fmt.n(lbft) + ' lb-ft'; },
    weight(lb) { if (lb == null) return '—'; return fmt.up('weightU') === 'kg' ? fmt.n(lb * 0.453592) + ' kg' : fmt.n(lb) + ' lb'; },
    econ(mpg, e) { if (mpg == null) return '—'; const u = fmt.up('econU'); if (e) return u === 'mpg' ? fmt.n(mpg) + ' MPGe' : fmt.n(33.705 / mpg * 100 / 1.609344, 1) + ' kWh/100 km'; return u === 'L/100 km' ? fmt.n(235.215 / mpg, 1) + ' L/100 km' : u === 'km/L' ? fmt.n(mpg * 0.425144, 1) + ' km/L' : fmt.n(mpg) + ' mpg'; },
    range(mi) { if (mi == null) return '—'; return D.S && D.S.settings.units === 'metric' ? fmt.n(mi * 1.609344) + ' km' : fmt.n(mi) + ' mi'; },
    vspeed(mph) { if (mph == null) return '—'; return D.S && D.S.settings.units === 'metric' ? fmt.n(mph * 1.609344) + ' km/h' : fmt.n(mph) + ' mph'; },
    // a specification value in the user's units
    spec(v, u) { if (typeof v !== 'number') return String(v) + (u && typeof v === 'number' ? ' ' + u : ''); switch (u) { case 'hp': return fmt.power(v); case 'lb-ft': return fmt.torque(v); case 'lb': return fmt.weight(v); case 'mpg': return fmt.econ(v); case 'MPGe': return fmt.econ(v, true); case 'mi': return fmt.range(v); case 'mph': return fmt.vspeed(v); case 'L': return v.toFixed(1) + ' L'; case 'USD': return fmt.money(v) + ' USD'; case 's': return v + ' s'; case 'h': return v + ' h'; case 'lb/hp': return fmt.up('weightU') === 'kg' ? (v * 0.453592 / 0.7457).toFixed(1) + ' kg/kW' : v + ' lb/hp'; default: return fmt.n(v, v % 1 ? 1 : 0) + (u ? ' ' + u : ''); } }
  };

  /* ---------- persistence (localStorage with in-memory fallback) ---------- */
  const KEY = 'drive.save.v2';
  let memStore = null, storageOK = true;
  try { const k = '__drive_t'; localStorage.setItem(k, '1'); localStorage.removeItem(k); } catch (e) { storageOK = false; }
  const store = {
    ok: () => storageOK,
    load() {
      try { const raw = storageOK ? localStorage.getItem(KEY) : memStore; if (raw) return JSON.parse(raw); } catch (e) { D.err && D.err('load', e); }
      const hot = window.claude && window.claude.hot && window.claude.hot.data;
      if (hot && hot.save) return hot.save;
      return null;
    },
    raw() { try { return storageOK ? localStorage.getItem(KEY) || '' : memStore || ''; } catch (e) { return ''; } },
    save(obj) {
      const raw = JSON.stringify(obj);
      try { if (storageOK) localStorage.setItem(KEY, raw); else memStore = raw; } catch (e) {
        memStore = raw; D.err && D.err('save (storage full?)', e); return false;
      }
      try { if (window.claude && window.claude.hot) window.claude.hot.data = { save: obj }; } catch (e) { }
      return true;
    },
    wipe() { try { storageOK && localStorage.removeItem(KEY); } catch (e) { } memStore = null; }
  };
  let saveT = 0;
  // Demo state is never persisted: it lives in memory and is rebuilt each time demo mode starts.
  // "B8" → "B8 generation"; "7th generation" stays as it is
  D.genName = l => /generation/i.test(String(l || '')) ? String(l) : String(l || '') + ' generation';
  function save(now) { clearTimeout(saveT); const go = () => { if (!D.S || D.S.demo) return true; D.S.lastSeen = Date.now(); return store.save(D.S); }; if (now) return go(); saveT = setTimeout(go, 400); return true; }

  /* ---------- error capture ---------- */
  const errors = [];
  function err(where, e) { const m = { t: Date.now(), where, msg: String(e && (e.message || e)).slice(0, 300) }; errors.push(m); if (errors.length > 50) errors.shift(); console.warn('[DRIVE]', where, e); }
  window.addEventListener('error', e => err('window', e.error || e.message));
  window.addEventListener('unhandledrejection', e => err('promise', e.reason));

  /* ---------- analytics (local, consent-gated) ---------- */
  function track(name, props) {
    if (!D.S) return;
    const a = D.S.analytics || (D.S.analytics = { events: [], funnel: {} });
    if (!a.funnel[name]) a.funnel[name] = Date.now();
    if (!D.S.settings.analytics) return;
    a.events.push({ n: name, t: Date.now(), p: props || null });
    if (a.events.length > 300) a.events.splice(0, a.events.length - 300);
  }

  /* ---------- icons (single consistent line set) ---------- */
  const P = {
    world: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.6"/>',
    garage: '<path d="M3 20V9l9-5 9 5v11"/><path d="M7 20v-6h10v6M7 17h10"/>',
    explore: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
    social: '<circle cx="9" cy="8" r="3.2"/><path d="M3 19.5c.6-3.3 3-5 6-5s5.4 1.7 6 5"/><path d="M16 5.2a3 3 0 0 1 0 5.6M18 14.6c1.6.6 2.7 2.2 3 4.9"/>',
    profile: '<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c.9-3.8 3.9-5.8 7.5-5.8s6.6 2 7.5 5.8"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 1.5M9.5 2.5h5M18.5 6.5l1.5-1.5"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
    bt: '<path d="m7 7 10 10-5 4V3l5 4L7 17"/>',
    trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.6"/><path d="m21 16-5-5-9 8"/>',
    drive: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.2"/><path d="M3.8 10.5c2.5-1 5.2-1.5 8.2-1.5s5.7.5 8.2 1.5M10 14l-3.5 6M14 14l3.5 6"/>',
    perf: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5l3.5-3.5M9.5 2.5h5M12 2.5v3.5"/>',
    community: '<circle cx="8" cy="9" r="3"/><circle cx="16.5" cy="9.5" r="2.5"/><path d="M2.5 19.5c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5M14 14.6c.8-.4 1.6-.6 2.5-.6 2.4 0 4.3 1.6 5 4.6"/>',
    garage2: '<path d="M3 20V9.5L12 4l9 5.5V20"/><path d="M6.5 20v-7h11v7M6.5 16h11"/>',
    doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
    grid: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    chev: '<path d="m9 5 7 7-7 7"/>', back: '<path d="m15 5-7 7 7 7"/>', down: '<path d="m5 9 7 7 7-7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
    play: '<path d="M7 4.5v15l12-7.5z"/>', stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    locate: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="7.5"/>',
    north: '<path d="m12 3 4.5 15L12 15l-4.5 3z"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    lock: '<rect x="5" y="11" width="14" height="9.5" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    star: '<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
    heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
    comment: '<path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.1A8 8 0 1 1 20 12z"/>',
    bookmark: '<path d="M6 4h12v17l-6-4-6 4z"/>',
    share: '<path d="M12 3v12M7.5 7.5 12 3l4.5 4.5"/><path d="M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/>',
    flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
    more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
    convoy: '<path d="M3 16h2.5M8 16h3M14 16h3M19.5 16H21"/><circle cx="5" cy="9" r="2"/><circle cx="12" cy="9" r="2"/><circle cx="19" cy="9" r="2"/>',
    club: '<path d="M12 3 4 6v6c0 4.5 3.4 7.8 8 9 4.6-1.2 8-4.5 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7M10 17h4"/>',
    flame: '<path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3 1.8-5 3.4-6.8.4 1.5 1.2 2.6 2.3 3.1C11 7.6 12.6 5 15 3c-.3 2.6.7 4.4 1.9 6 1 1.4 1.6 2.9 1.6 4.8C18.5 18.4 15.9 21 12 21z"/><path d="M12 21c-1.6 0-2.7-1.1-2.7-2.6 0-1.7 1.4-2.6 2.2-4 .9 1.1 3.2 2.2 3.2 4 0 1.5-1.1 2.6-2.7 2.6z"/>',
    bolt: '<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>',
    fuel: '<path d="M5 20V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v15M4 20h11M5 10h9M14 8l3 2v7a1.5 1.5 0 0 0 3 0V9l-3-3"/>',
    gauge: '<path d="M4.5 17a8.5 8.5 0 1 1 15 0"/><path d="m12 13 4-4.5"/><circle cx="12" cy="13" r="1.2"/>',
    route: '<circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="6" r="2.2"/><path d="M8 18h7.5a3.5 3.5 0 0 0 0-7h-7a3.5 3.5 0 0 1 0-7H16"/>',
    camera: '<path d="M4 8h3l1.6-2.5h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    ghost: '<path d="M5 20V11a7 7 0 0 1 14 0v9l-2.3-1.6L14.3 20 12 18.4 9.7 20l-2.4-1.6z"/><circle cx="9.5" cy="11" r=".8"/><circle cx="14.5" cy="11" r=".8"/>',
    shield: '<path d="M12 3 4 6v6c0 4.5 3.4 7.8 8 9 4.6-1.2 8-4.5 8-9V6z"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 19.5c.6-3.3 3-5 6-5s5.4 1.7 6 5M16 5.2a3 3 0 0 1 0 5.6M18 14.6c1.6.6 2.7 2.2 3 4.9"/>',
    user: '<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c.8-3.8 3.7-6 7.5-6s6.7 2.2 7.5 6"/>',
    calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
    pin: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.6"/>',
    swap: '<path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>',
    left: '<path d="M15 5 8 12l7 7"/>', right: '<path d="m9 5 7 7-7 7"/>', up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    uturn: '<path d="M8 20V9a5 5 0 0 1 10 0v4"/><path d="m14.5 10 3.5 3.5 3.5-3.5"/>',
    sound: '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
    mute: '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
    view: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 15h18M8 19v-4"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
    warn: '<path d="M12 4 2.5 20h19z"/><path d="M12 10v4.5M12 17v.4"/>',
    spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
    wrench: '<path d="M14.5 6.5a4 4 0 0 0-5.2 5.2L4 17l3 3 5.3-5.3a4 4 0 0 0 5.2-5.2L15 12l-3-3z"/>',
    paint: '<path d="M4 15c0-3 2.5-4 4-4s3 1 3 3-1.5 2-1.5 3.5S11 20 13 20c4 0 7-3.4 7-8a8 8 0 0 0-16 0"/><circle cx="8" cy="8" r=".9"/><circle cx="12" cy="6.5" r=".9"/><circle cx="16" cy="8.5" r=".9"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    cloud: '<path d="M7 18h10a4 4 0 0 0 .6-8A6 6 0 0 0 6 9.5 4.3 4.3 0 0 0 7 18z"/>',
    sat: '<path d="M12 21a9 9 0 1 0 0-18"/><path d="M12 12 6 6M3 3l3 3"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8" r="1.3"/>',
    logout: '<path d="M10 5H5v14h5M15 8l4 4-4 4M19 12H9"/>',
    bug: '<rect x="7" y="8" width="10" height="12" rx="5"/><path d="M12 12v8M4 12h3M17 12h3M5 18l2.5-1.5M19 18l-2.5-1.5M5 6l2.5 2M19 6l-2.5 2M9.5 8a2.5 2.5 0 0 1 5 0"/>',
    car: '<path d="M4 16v-3l2-5h12l2 5v3"/><path d="M3 16h18v3H3z"/><circle cx="7.5" cy="16" r="1"/><circle cx="16.5" cy="16" r="1"/>',
    road: '<path d="M8 3 4 21M16 3l4 18M12 4v3M12 10v4M12 17v3"/>',
    town: '<path d="M3 21h18M5 21V10l5-3v14M10 21V5l7 3v13M13 10h1M13 13h1M13 16h1"/>',
    mountain: '<path d="m2 20 7-12 4 6 2-3 7 9z"/>',
    coffee: '<path d="M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 3v3M12 3v3"/>',
    museum: '<path d="M3 21h18M4 10h16M12 3l9 5H3zM6 10v8M10 10v8M14 10v8M18 10v8"/>',
    flagc: '<path d="M5 21V4h14v10H5"/><path d="M5 4h4.7v3.3H5zM14.3 4H19v3.3h-4.7zM9.7 7.3h4.6v3.4H9.7zM5 10.7h4.7V14H5zM14.3 10.7H19V14h-4.7z"/>',
    meet: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7"/><path d="M12 2v3M12 19v3"/>',
    gift: '<rect x="3.5" y="9" width="17" height="11" rx="1"/><path d="M12 9v11M3.5 13h17M12 9C9 9 7 4 9.5 4S12 9 12 9zM12 9c3 0 5-5 2.5-5S12 9 12 9z"/>',
    photo: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="m21 16-5-5-8 8"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    seal: '<path d="M12 2.5l2.3 1.7 2.8-.3 1.1 2.6 2.6 1.1-.3 2.8 1.7 2.3-1.7 2.3.3 2.8-2.6 1.1-1.1 2.6-2.8-.3L12 21.5l-2.3-1.7-2.8.3-1.1-2.6-2.6-1.1.3-2.8L1.8 12l1.7-2.3-.3-2.8 2.6-1.1 1.1-2.6 2.8.3z"/><path d="M8.5 12.2l2.4 2.3 4.6-4.8"/>',
    vcheck: '<path d="M12 2.5l2.3 1.7 2.8-.3 1.1 2.6 2.6 1.1-.3 2.8 1.7 2.3-1.7 2.3.3 2.8-2.6 1.1-1.1 2.6-2.8-.3L12 21.5l-2.3-1.7-2.8.3-1.1-2.6-2.6-1.1.3-2.8L1.8 12l1.7-2.3-.3-2.8 2.6-1.1 1.1-2.6 2.8.3z"/><path d="M8.5 12.2l2.4 2.3 4.6-4.8"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    report: '<path d="M4 10v4a1 1 0 0 0 1 1h2l5 4V5L7 9H5a1 1 0 0 0-1 1z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"/>',
    police: '<path d="M12 3l7 3v5c0 4.6-3 8.3-7 10-4-1.7-7-5.4-7-10V6z"/><path d="M12 8.2l1.1 2.3 2.5.3-1.8 1.7.5 2.5-2.3-1.2-2.3 1.2.5-2.5-1.8-1.7 2.5-.3z"/>',
    crash: '<path d="M3 15l2-5h8l2 5"/><path d="M3 15h12v3H3z"/><circle cx="6" cy="18" r="1.4"/><circle cx="12" cy="18" r="1.4"/><path d="M17 4l1 3 3-1-2 3 3 1-3 1 1 3"/>',
    hazard: '<path d="M12 3.5L2.5 20h19z"/><path d="M12 10v4.5M12 17.3v.2"/>',
    traffic: '<rect x="8" y="2.5" width="8" height="19" rx="3"/><circle cx="12" cy="7" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="17" r="1.6"/>',
    closure: '<circle cx="12" cy="12" r="9"/><path d="M7 12h10"/>',
    cone: '<path d="M10 3h4l4.5 15h-13z"/><path d="M8 11h8M6.8 15h10.4M3 21h18"/>',
    weather: '<path d="M7 16a4 4 0 1 1 .6-7.95A5.5 5.5 0 0 1 18 9.5a3.3 3.3 0 0 1-.5 6.5z"/><path d="M8 19l-1 2M12 19l-1 2M16 19l-1 2"/>',
    speedcam: '<rect x="3" y="7" width="13" height="9" rx="2"/><circle cx="9.5" cy="11.5" r="2.5"/><path d="M16 10l5-2v7l-5-2M8 16v4"/>',
    thumbup: '<path d="M7 10v10H4V10zM7 10l4-7a2 2 0 0 1 2.5 2.4L12.5 9H19a2 2 0 0 1 2 2.3l-1.2 6.8A2 2 0 0 1 17.8 20H7"/>',
    thumbdown: '<path d="M7 14V4H4v10zM7 14l4 7a2 2 0 0 0 2.5-2.4L12.5 15H19a2 2 0 0 0 2-2.3l-1.2-6.8A2 2 0 0 0 17.8 4H7"/>'
  };
  const ic = (n, cls) => '<svg class="' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (P[n] || P.info) + '</svg>';

  /* ---------- haptics & sound ---------- */
  function haptic(kind) {
    if (!D.S || !D.S.settings.haptics) return;
    try { navigator.vibrate && navigator.vibrate(kind === 'heavy' ? 30 : kind === 'success' ? [12, 40, 18] : 8); } catch (e) { }
  }
  let actx = null;
  function audio() {
    if (!D.S || !D.S.settings.sound) return null;
    try { if (!actx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; actx = new AC(); } if (actx.state === 'suspended') actx.resume(); } catch (e) { return null; }
    return actx;
  }
  function blip(type) {
    const a = audio(); if (!a) return;
    try {
      const t = a.currentTime, o = a.createOscillator(), g = a.createGain();
      const seq = { tap: [[880, .04]], xp: [[660, .07], [990, .1]], level: [[523, .1], [659, .1], [784, .1], [1047, .24]], ach: [[784, .09], [1175, .22]], err: [[220, .15]], join: [[440, .08], [660, .12]] }[type] || [[700, .05]];
      o.type = 'sine'; o.connect(g); g.connect(a.destination);
      let tt = t; g.gain.setValueAtTime(0, t);
      seq.forEach(([f, d]) => { o.frequency.setValueAtTime(f, tt); g.gain.setValueAtTime(.08, tt); g.gain.exponentialRampToValueAtTime(.0008, tt + d); tt += d; });
      o.start(t); o.stop(tt + .02);
    } catch (e) { }
  }

  /* ---------- toasts ---------- */
  function toast(msg, icon, opts) {
    const box = $('#toasts'); if (!box) return;
    const el = document.createElement('div'); el.className = 'toast';
    el.innerHTML = '<div class="ti" style="' + (opts && opts.color ? 'color:' + opts.color : '') + '">' + ic(icon || 'info') + '</div><div>' + msg + '</div>';
    box.appendChild(el);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, (opts && opts.ms) || 2600);
  }
  function xpFly(amount, x, y) {
    const fx = $('#fx'); if (!fx) return;
    const el = document.createElement('div'); el.className = 'xpfly num';
    el.textContent = '+' + amount + ' XP';
    el.style.left = (x == null ? document.body.clientWidth / 2 : x) + 'px'; el.style.top = (y == null ? document.body.clientHeight * .42 : y) + 'px';
    fx.appendChild(el); setTimeout(() => el.remove(), 1400);
  }

  /* ---------- bottom sheets ---------- */
  const sheets = [];
  function sheet(opts) {
    const host = $('#sheets');
    const bg = document.createElement('div'); bg.className = 'sheet-bg';
    const el = document.createElement('div'); el.className = 'sheet' + (opts.full ? ' full' : '');
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    el.innerHTML = '<div class="grab"></div><div class="sh"><h3>' + (opts.title || '') + '</h3><button class="ibtn sm" data-x aria-label="Close">' + ic('close') + '</button></div><div class="sb"></div>';
    if (!opts.title) el.querySelector('.sh h3').innerHTML = '&nbsp;';
    host.appendChild(bg); host.appendChild(el);
    const body = el.querySelector('.sb');
    const api = {
      el, body,
      set(html) { body.innerHTML = html; return api; },
      title(t) { el.querySelector('.sh h3').innerHTML = t; },
      close() {
        if (api.closed) return; api.closed = true;
        el.classList.remove('on'); bg.classList.remove('on');
        const i = sheets.indexOf(api); if (i >= 0) sheets.splice(i, 1);
        setTimeout(() => { el.remove(); bg.remove(); }, 340);
        opts.onClose && opts.onClose();
      }
    };
    if (opts.html) body.innerHTML = opts.html;
    bg.onclick = api.close; el.querySelector('[data-x]').onclick = api.close;
    // drag to dismiss from the grab handle / header
    let sy = null, dy = 0;
    const hd = [el.querySelector('.grab'), el.querySelector('.sh')];
    hd.forEach(h => {
      h.addEventListener('touchstart', e => { sy = e.touches[0].clientY; dy = 0; el.style.transition = 'none'; }, { passive: true });
      h.addEventListener('touchmove', e => { if (sy == null) return; dy = Math.max(0, e.touches[0].clientY - sy); el.style.transform = 'translateY(' + dy + 'px)'; }, { passive: true });
      h.addEventListener('touchend', () => { el.style.transition = ''; el.style.transform = ''; if (dy > 90) api.close(); sy = null; });
    });
    sheets.push(api);
    requestAnimationFrame(() => requestAnimationFrame(() => { el.classList.add('on'); bg.classList.add('on'); }));
    opts.onOpen && opts.onOpen(api);
    return api;
  }
  function closeAllSheets() { sheets.slice().forEach(s => s.close()); }
  function confirmSheet(title, msg, okLabel, onOk, danger) {
    if (typeof title === 'object') { const o = title; onOk = msg; title = o.title; msg = o.body; okLabel = o.ok || 'OK'; danger = o.danger; }
    const s = sheet({ title, html: '<p class="dim" style="margin:0 0 18px">' + msg + '</p><div class="g2"><button class="btn ghost" data-c>Cancel</button><button class="btn ' + (danger ? 'red' : '') + '" data-o>' + okLabel + '</button></div>' });
    s.body.querySelector('[data-c]').onclick = s.close;
    s.body.querySelector('[data-o]').onclick = () => { s.close(); onOk(); };
  }

  /* delegated click helper: data-act="name" args in data-* */
  const actions = {};
  function on(name, fn) { actions[name] = fn; }
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const fn = actions[t.dataset.act]; if (!fn) return;
    e.preventDefault();
    try { fn(t, e); } catch (x) { err('act:' + t.dataset.act, x); }
  });

  function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(() => true, () => fallbackCopy(text));
    } catch (e) { }
    return Promise.resolve(fallbackCopy(text));
  }
  function fallbackCopy(text) { try { const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok; } catch (e) { return false; } }

  const reduced = () => (D.S && D.S.settings.reducedMotion) || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

  // the running version = the app-shell cache name the service worker installed (e.g. drive-v6-2 → 6.2)
  function appVersion() {
    const show = v => document.querySelectorAll('.appver:not([data-v])').forEach(e => { e.textContent = v; e.dataset.v = 1; });
    const fmtV = c => 'version ' + c.replace('drive-v', '').replace('-', '.');
    // without a service worker the page always loads the current files, so sw.js names the running version
    const fromFile = () => fetch('sw.js', { cache: 'no-store' }).then(r => r.text()).then(t => { const m = t.match(/const V = '(drive-v[\d-]+)'/); show(m ? fmtV(m[1]) : 'version unknown'); }).catch(() => show('version unknown'));
    if (!('caches' in window) || !(navigator.serviceWorker && navigator.serviceWorker.controller)) return fromFile();
    caches.keys().then(k => { const c = k.filter(n => /^drive-v\d/.test(n)).sort().pop(); c ? show(fmtV(c)) : fromFile(); }).catch(fromFile);
  }
  new MutationObserver(() => { if (document.querySelector('.appver:not([data-v])')) appVersion(); }).observe(document.documentElement, { childList: true, subtree: true });
  Object.assign(D, { appVersion, $, $$, esc, clamp, lerp, uid, rng, hash, dayKey, weekKey, monthKey, fmt, store, save, err, errors, track, ic, haptic, blip, audio, toast, xpFly, sheet, closeAllSheets, confirmSheet, on, copyText, reduced });
})(window.D);
