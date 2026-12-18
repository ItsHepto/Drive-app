/* DRIVE — boot, tabs, demo switching, theme */
(function (D) {
  'use strict';
  const TABS = [['drive', 'Drive', 'drive'], ['garage', 'Garage', 'garage2'], ['perf', 'Performance', 'perf'], ['community', 'Community', 'community'], ['profile', 'Profile', 'profile']];
  D.curTab = 'drive';
  let real = null;

  function loadReal() {
    const raw = D.store.load();
    let s = null; try { s = D.store2.migrate(raw); } catch (e) { D.err('migrate', e); }
    if (!s) s = D.store2.fresh();
    s.demo = false;
    return s;
  }
  function boot() {
    try {
      D.ui.popAll(); D.closeAllSheets && D.closeAllSheets(); D.onboard.close();
      if (D.rec.state.on) D.rec.finish(true);
      real = loadReal(); D.S = real;
      applyTheme(); buildTabbar();
      D.$('#app').hidden = false;
      D.drive.rebuild();
      go('drive');
      D.net.start(); D.social.reset();
      if (D.add) D.add.startHydration();
      migrateCars();
      if (!D.S.onboarded) D.onboard.welcome();
    } catch (e) { D.err('boot', e); D.$('#app').hidden = false; }
    const b = D.$('#boot'); if (b) { b.style.opacity = 0; setTimeout(() => b.remove(), 480); }
  }
  /* v4 catalog migration: adds a catalog link (cfg) to existing cars. Never removes or rewrites user data. */
  function migrateCars() {
    const S = D.S; if (!S || S.demo || !Array.isArray(S.cars)) return;
    if ((S.mig || 0) < 4) {
      S.cars.forEach(c => {
        if (c.cfg) return;
        const v = c.vid && D.vById(c.vid), sp = c.spec || {};
        const make = v ? v.make : sp.make, model = v ? v.model : sp.model;
        if (!make && !model) return;
        c.cfg = { src: v ? 'ref' : 'user', legacy: true, at: Date.now(), make: make || '', makeId: D.vds ? D.vds.slug(make) : '', famName: model || '', year: c.year || (v && v.yrs ? v.yrs[0] : null) };
      });
      S.mig = 4; D.save(true);
    }
    if (!D.vds) return;
    const todo = S.cars.filter(c => c.cfg && c.cfg.legacy && !c.cfg.famId && !c.cfg.famTried);
    if (!todo.length) return;
    D.vds.index().then(I => {
      if (!I.fams.length) return;
      let ch = false;
      todo.forEach(c => {
        const cf = c.cfg, mk = I.makeById[cf.makeId] || I.makes.find(m => D.vds.compact(m.name) === D.vds.compact(cf.make));
        cf.famTried = true; ch = true;
        if (!mk) return;
        const want = D.vds.compact(cf.famName), y = cf.year;
        const cand = mk.fams.filter(f => !y || f.years.includes(y));
        const f = cand.find(f => D.vds.compact(f.name) === want) || cand.filter(f => want.startsWith(D.vds.compact(f.name)) || (f.models || []).some(m => D.vds.compact(m) === want)).sort((a, b) => b.name.length - a.name.length)[0];
        if (f) { cf.famId = f.id; cf.makeId = mk.id; }
      });
      if (ch) D.save();
    }).catch(() => {});
  }
  function buildTabbar() {
    const tb = D.$('#tabbar');
    tb.innerHTML = TABS.map(([k, n, i]) => '<button data-tab="' + k + '" aria-label="' + n + '">' + D.ic(i) + '<span>' + n + '</span></button>').join('');
    tb.querySelectorAll('button').forEach(b => b.onclick = () => { if (b.dataset.tab === D.curTab) { const s = D.$('#scr-' + D.curTab); if (s && s.scrollTop > 0) s.scrollTo({ top: 0, behavior: 'smooth' }); return; } D.haptic('light'); go(b.dataset.tab); });
    refreshTabbar();
  }
  function refreshTabbar() {
    D.$$('#tabbar button').forEach(b => { b.classList.toggle('on', b.dataset.tab === D.curTab); const r = b.querySelector('.rec'); const want = b.dataset.tab === 'drive' && D.rec.state.on; if (want && !r) { const i = document.createElement('i'); i.className = 'rec'; b.appendChild(i); } else if (!want && r) r.remove(); });
  }
  function go(tab) {
    D.ui.popAll();
    D.curTab = tab;
    D.$$('#screens .screen').forEach(s => s.classList.toggle('on', s.dataset.tab === tab));
    refreshTabbar(); render(tab);
    D.track('tab_' + tab);
  }
  function render(tab) {
    try {
      if (tab === 'drive') D.drive.show();
      else if (tab === 'garage') D.garage.render();
      else if (tab === 'perf') D.perfUI.render();
      else if (tab === 'community') D.community.render();
      else if (tab === 'profile') D.profile.render();
    } catch (e) { D.err('render ' + tab, e); D.$('#scr-' + tab).innerHTML = '<div class="empty" style="padding-top:120px"><h3>Something went wrong</h3><p>' + D.esc(e.message) + '</p></div>'; }
  }
  D.on('goDrive', () => go('drive'));
  D.on('goAddCar', () => { go('garage'); D.garage.addCar(); });
  function refreshTab() { render(D.curTab); D.ui.refreshPages(); }
  function applyTheme() {
    const t = D.S.settings.theme, dark = t === 'auto' ? !matchMedia('(prefers-color-scheme: light)').matches : t !== 'light';
    document.documentElement.setAttribute('data-app-theme', dark ? 'dark' : 'light');
    const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = dark ? '#000000' : '#f4f4f2';
    if (D.drive.V.M) D.drive.V.M.setTheme();
    applyText(); applyFrame();
  }
  // big screens (laptop/desktop with a mouse): show the app at phone size unless turned off
  const BIG = matchMedia('(min-width:700px) and (min-height:560px) and (hover:hover) and (pointer:fine)');
  function applyFrame() {
    let full = false; try { full = localStorage.getItem('drive-deskview') === 'full'; } catch (e) {}
    const on = BIG.matches && !full, r = document.documentElement;
    if (r.classList.contains('pf') !== on) { r.classList.toggle('pf', on); setTimeout(() => window.dispatchEvent(new Event('resize')), 0); }
  }
  D.bigScreen = () => BIG.matches;
  BIG.addEventListener && BIG.addEventListener('change', () => D.S && applyFrame());
  // text size: 'auto' follows the iPhone's Text Size setting (read through the system body font), or a fixed step
  function sysText() { const p = document.createElement('p'); p.style.cssText = 'font:-apple-system-body;position:absolute;visibility:hidden'; p.textContent = 'x'; document.body.appendChild(p); const fs = parseFloat(getComputedStyle(p).fontSize) || 17; p.remove(); return /-apple-system-body/.test(p.style.font) || CSS.supports('font', '-apple-system-body') ? fs / 17 : 1; }
  function applyText() {
    const v = D.S.settings.textSize || 'auto', z = v === 'auto' ? Math.min(1.3, Math.max(1, Math.round(sysText() * 20) / 20)) : (+v || 1);
    const r = document.documentElement; if (z > 1.001) { r.setAttribute('data-tz', ''); r.style.setProperty('--tz', z); } else { r.removeAttribute('data-tz'); r.style.removeProperty('--tz'); }
  }
  function setDemo(on) {
    if (!!D.S.demo === !!on) return;
    if (D.rec.state.on) { D.toast('Finish the current drive first', 'warn'); return; }
    if (D.perf.session.state !== 'idle' && D.perf.session.state !== 'done') D.perf.disarm(true);
    D.gps.stopReplay();
    D.ui.popAll(); D.closeAllSheets && D.closeAllSheets(); D.onboard.close();
    if (on) { D.save(true); D.S = D.demo.build(); D.S.settings.units = real.settings.units; D.S.settings.theme = real.settings.theme; }
    else D.S = real;
    applyTheme();
    D.drive.rebuild();
    go(D.curTab);
    D.net.start(); D.social.reset();
    D.toast(on ? 'Demo mode · sample data, clearly labelled' : 'Demo mode off · your data', on ? 'play' : 'check', { ms: 2600 });
  }

  // keep demo-only state out of the real save; warn when the page is hidden mid-recording (handled in gps.js)
  matchMedia('(prefers-color-scheme: light)').addEventListener && matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => D.S && D.S.settings.theme === 'auto' && applyTheme());
  window.addEventListener('pagehide', () => { if (D.S && !D.S.demo) D.save(true); });

  // installable app shell: only where service workers are permitted (the hosted version)
  if ('serviceWorker' in navigator && location.protocol === 'https:' && window.top === window && !/claude|anthropic|usercontent/.test(location.hostname)) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(e => D.err('sw', e)));
    // a new version finished downloading: switch to it right away if the app just opened, otherwise the next time
    // DRIVE comes back to the screen. Never while a drive is being recorded.
    const had = !!navigator.serviceWorker.controller, t0 = Date.now(); let pending = false;
    const reloadIfQuiet = () => { if (!pending || (D.rec && D.rec.state.on) || (D.perf && D.perf.session && !['idle', 'done'].includes(D.perf.session.state))) return; pending = false; location.reload(); };
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had) return; pending = true; if (Date.now() - t0 < 10000) reloadIfQuiet(); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reloadIfQuiet(); });
  }

  Object.assign(D, { boot, go, refreshTab, refreshTabbar, applyTheme, setDemo, real: () => real });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(window.D);
