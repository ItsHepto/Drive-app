/* DRIVE — shared UI: page stack, vehicle imagery, charts, route thumbnails, share cards */
(function (D) {
  'use strict';
  const esc = s => D.esc(s);

  /* ---------- page stack (push/pop full-screen pages) ---------- */
  const stack = [];
  function push(o) {
    const host = D.$('#pages');
    const el = document.createElement('div'); el.className = 'page';
    el.innerHTML = '<div class="pbar' + (o.over ? ' over' : '') + '"><button class="ibtn" data-back aria-label="Back">' + D.ic('back') + '</button><h3>' + esc(o.title || '') + '</h3>' + (o.action ? '<button class="ibtn" data-pact aria-label="' + esc(o.action.label) + '">' + D.ic(o.action.icon) + '</button>' : '<span style="width:38px"></span>') + '</div><div class="pc"></div>';
    host.appendChild(el);
    const api = { el, body: el.querySelector('.pc'), close: () => pop(api), refresh: () => { try { o.render(api); } catch (e) { D.err('page ' + o.title, e); } }, o };
    el.querySelector('[data-back]').onclick = () => pop(api);
    if (o.action) el.querySelector('[data-pact]').onclick = () => o.action.fn(api);
    stack.push(api);
    api.refresh();
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
    // edge swipe back
    let sx = null, dx = 0;
    el.addEventListener('touchstart', e => { const t = e.touches[0]; if (t.clientX < 24) { sx = t.clientX; dx = 0; el.style.transition = 'none'; } }, { passive: true });
    el.addEventListener('touchmove', e => { if (sx == null) return; dx = Math.max(0, e.touches[0].clientX - sx); el.style.transform = 'translateX(' + dx + 'px)'; }, { passive: true });
    el.addEventListener('touchend', () => { if (sx == null) return; el.style.transition = ''; el.style.transform = ''; if (dx > 90) pop(api); sx = null; });
    return api;
  }
  function pop(api) {
    const i = stack.indexOf(api); if (i < 0) return;
    stack.splice(i, 1); api.el.classList.remove('on');
    setTimeout(() => api.el.remove(), 380);
    api.o.onClose && api.o.onClose();
    const top = stack[stack.length - 1]; if (top) top.refresh(); else D.refreshTab && D.refreshTab();
  }
  function popAll() { stack.slice().forEach(p => { p.el.remove(); }); stack.length = 0; }
  const refreshPages = () => stack.forEach(p => p.refresh());

  /* ---------- vehicle imagery ---------- */
  // Priority: owner's photo > licensed reference photo (photos/manifest) > original illustration
  function photoFor(car, vid) {
    if (car && car.photos && car.photos.length) return { src: car.photos[car.hero || 0] || car.photos[0], own: true };
    const id = vid || (car && car.vid);
    const P = D.PHOTOS && id && D.PHOTOS[id];
    // a reference photo only stands in for a car whose model year that photo's entry covers
    const v = id && D.vById(id);
    if (P && !(car && car.year && v && v.yrs && (car.year < v.yrs[0] || car.year > v.yrs[1]))) return { src: P.f, credit: P.a + ' · ' + P.l + (P.s ? ' · edited' : ''), ref: true, studio: !!P.s };
    const g = car && car.cfg && car.cfg.gen;
    const gp = g && g.photo && D.vds ? D.vds.localize(g.photo) : g && g.photo;
    if (gp && gp.t960) return { src: gp.t960, remote: gp.remote && gp.remote.t960, srcset: gp.t500 && !gp.local ? gp.t500 + ' 500w, ' + gp.t960 + ' 960w' : null, credit: 'Representative · ' + D.genName(g.label) + ' · ' + (g.photo.author ? g.photo.author + ' · ' : '') + (g.photo.license || ''), ref: true, rep: true };
    return null;
  }
  /* Placeholder silhouettes (img/sil/*.png), tinted with the car's paint through a CSS mask */
  const OFFROAD = /wrangler|g ?63|g-class|g ?550|bronco(?! sport)|defender|4runner|land cruiser|gladiator/i;
  function silKind(body, name) {
    const b = String(body || '').toLowerCase();
    if (OFFROAD.test(name || '')) return 'offroad';
    if (/pickup|truck|\bcab\b|supercrew|crew cab/.test(b)) return 'truck';
    if (/van|minivan/.test(b)) return 'van';
    if (/wagon|estate/.test(b)) return 'wagon';
    if (/hatch/.test(b)) return 'hatch';
    if (/suv|sport utility|crossover|box|mpv|multipurpose/.test(b)) return 'suv';
    if (/coupe|roadster|convertible|cabrio|fastback|gt|hyper|mid|muscle|rear|wedge|two seat|minicompact/.test(b)) return 'sports';
    return 'sedan';
  }
  // paint tint for silhouettes: none → the theme's neutral grey (CSS --silc). Very dark paint is lifted so it
  // still reads on the dark card; very light paint gets an outline in light mode (data-l).
  function silPaint(c) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '')); if (!m) return null;
    const n = parseInt(m[1], 16), r = n >> 16, g = n >> 8 & 255, b = n & 255, l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return { c: l < 58 ? '#3d4148' : '#' + m[1], light: l > 165 };
  }
  function silHTML(body, name, paint) {
    const k = silKind(body, name), p = silPaint(paint);
    return '<div class="sil sil-' + k + '"' + (p && p.light ? ' data-l="1"' : '') + ' style="' + (p ? '--sc:' + esc(p.c) + ';' : '') + '-webkit-mask-image:url(img/sil/' + k + '.png);mask-image:url(img/sil/' + k + '.png)" role="img" aria-label="' + esc((name ? name + ' · ' : '') + k + ' silhouette') + '"></div><i class="silg"></i>';
  }
  // manufacturer mark: Simple Icons logo (CC0; trademarks of their owners) as a tinted mask, else a monogram
  function logo(makeId, name) {
    const L = D.LOGOS && D.LOGOS[makeId];
    if (L) return '<span class="mlogo" role="img" aria-label="' + esc(name || L.t) + ' logo"><i style="-webkit-mask-image:url(img/logos/' + esc(makeId) + '.svg);mask-image:url(img/logos/' + esc(makeId) + '.svg)"></i></span>';
    const ini = String(name || makeId).split(/[\s-]+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase();
    return '<span class="mlogo mono" aria-hidden="true">' + esc(ini) + '</span>';
  }
  function imgFail(img) {
    // Wikimedia answers bursts with a short 429: retry a photo twice, spaced out, before showing the silhouette
    // a self-hosted copy that's missing (e.g. not deployed yet): switch to the Wikimedia original
    if (img.dataset.remote && /^img\/photos\//.test(img.getAttribute('src') || '')) { const r = img.dataset.remote; delete img.dataset.remote; img.removeAttribute('srcset'); img.setAttribute('src', r); return; }
    const n = +(img.dataset.retry || 0), src = img.getAttribute('src') || '';
    if (n < 2 && /upload\.wikimedia\.org/.test(src)) {
      img.dataset.retry = n + 1; const ss = img.getAttribute('srcset');
      setTimeout(() => { if (!img.isConnected) return; img.removeAttribute('srcset'); img.setAttribute('src', ''); if (ss) img.setAttribute('srcset', ss); img.setAttribute('src', src); }, 1500 + Math.random() * 3000 * (n + 1));
      return;
    }
    const box = img.closest('.ph-img'); if (!box) return; box.classList.add('art', 'failed'); box.classList.remove('rep', 'studio'); img.remove(); box.querySelectorAll('.cr, .credit, .ill').forEach(n => n.remove()); box.insertAdjacentHTML('beforeend', '<div class="ill">PHOTO UNAVAILABLE</div>'); if (!box.querySelector('.sil')) box.insertAdjacentHTML('afterbegin', silHTML(box.dataset.body || 'sedan', box.dataset.name || '', box.dataset.paint)); }
  function carImg(o) {
    // o: {car, vid, cls, credit:bool, eager}
    const car = o.car || null, vid = o.vid || (car && car.vid);
    const v = vid ? D.vById(vid) : null;
    const p = photoFor(car, vid);
    const alt = car ? D.st.carName(car) : v ? v.make + ' ' + v.model : 'Vehicle photo';
    const f = car ? D.st.factory(car) : null;
    const art = (v && (!car || !car.year || !v.yrs || (car.year >= v.yrs[0] && car.year <= v.yrs[1]))) ? v : { id: 'x', name: car ? D.st.carName(car) : 'Vehicle', body: (f && f.body) || (car && car.spec && car.spec.body) || (car && car.cfg && ((car.cfg.vin && car.cfg.vin.body) || (car.cfg.c && car.cfg.c.vc))) || (car && car.cfg && car.cfg.famId && D.vds ? D.vds.famLook(car.cfg.famId, car.cfg.gen).body : '') || 'sedan', color: '#8a8d92' };
    const col = car && car.colorHex ? car.colorHex : art.color;
    if (p) return '<div class="ph-img ' + (p.studio ? 'studio ' : '') + (p.rep ? 'rep ' : '') + (o.cls || '') + '" data-body="' + esc(art.body || '') + '" data-name="' + esc(art.model ? art.make + ' ' + art.model : art.name || '') + '" data-paint="' + esc(col || '') + '"><img src="' + esc(p.src) + '"' + (p.remote ? ' data-remote="' + esc(p.remote) + '"' : '') + (p.srcset ? ' srcset="' + esc(p.srcset) + '" sizes="(max-width: 600px) 100vw, 600px"' : '') + ' alt="' + esc(alt) + '"' + (o.eager ? '' : ' loading="lazy"') + ' decoding="async" onerror="D.ui.imgFail(this)">' + (o.credit && p.credit ? '<div class="cr">' + esc(p.credit) + '</div>' : '') + (p.rep && o.label !== false ? '<div class="ill">REPRESENTATIVE</div>' : '') + '</div>';
    const hyd = car && (car.cfg || car.spec) && !(car.photos && car.photos.length) ? ' data-hydc="' + esc(car.id) + '"' + (o.credit ? ' data-cr="1"' : '') : '';
    return '<div class="ph-img art ' + (o.cls || '') + '"' + hyd + '>' + silHTML(art.body, art.model ? art.make + ' ' + art.model : art.name, col) + (o.label !== false && o.credit ? '<div class="ill">PLACEHOLDER · ADD YOUR PHOTO</div>' : '') + '</div>';
  }
  function credit(vid) { const P = D.PHOTOS && D.PHOTOS[vid]; return P ? 'Photo: ' + P.a + ', ' + P.l + ', via Wikimedia Commons' : ''; }

  function avatar(name, photo, cls) {
    if (photo) return '<div class="av ' + (cls || '') + '"><img src="' + esc(photo) + '" alt=""></div>';
    const ini = (name || 'D').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
    return '<div class="av ' + (cls || '') + '">' + esc(ini) + '</div>';
  }

  /* ---------- formatting ---------- */
  const dur = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? h + 'h ' + m + 'm' : m ? m + 'm' : s + 's'; };
  const clock = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(ss).padStart(2, '0'); };
  const dateS = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
  const dayS = t => { const d = new Date(t), n = new Date(); const diff = Math.floor((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5); return diff === 0 ? 'Today' : diff === 1 ? 'Yesterday' : diff < 7 ? d.toLocaleDateString('en-US', { weekday: 'long' }) : dateS(t); };
  const timeS = t => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const elevS = m => D.S.settings.units === 'metric' ? D.fmt.n(m) + ' m' : D.fmt.n(m * 3.28084) + ' ft';
  D.f2 = { dur, clock, dateS, dayS, timeS, elevS };

  /* ---------- route thumbnail (SVG, no basemap) ---------- */
  function routeSVG(poly, o) {
    o = o || {};
    const pts = typeof poly === 'string' ? D.geo.decode(poly) : poly;
    if (!pts || pts.length < 2) return '<svg viewBox="0 0 100 70"></svg>';
    const b = D.geo.bbox(pts), kx = Math.cos((b.s + b.n) / 2 * Math.PI / 180);
    const w = Math.max(1e-6, (b.e - b.w) * kx), h = Math.max(1e-6, b.n - b.s), W = o.w || 100, H = o.h || 70, pad = o.pad == null ? 8 : o.pad;
    const sc = Math.min((W - pad * 2) / w, (H - pad * 2) / h), ox = (W - w * sc) / 2, oy = (H - h * sc) / 2;
    const P = pts.map(p => [ox + (p.lon - b.w) * kx * sc, oy + (b.n - p.lat) * sc]);
    const d = 'M' + P.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L');
    const s = P[0], e = P[P.length - 1];
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet"><path d="' + d + '" fill="none" stroke="' + (o.col || 'var(--acc)') + '" stroke-width="' + (o.sw || 2.4) + '" stroke-linecap="round" stroke-linejoin="round"/>' + (o.ends === false ? '' : '<circle cx="' + s[0].toFixed(1) + '" cy="' + s[1].toFixed(1) + '" r="' + (o.r || 2.6) + '" fill="var(--ink)"/><circle cx="' + e[0].toFixed(1) + '" cy="' + e[1].toFixed(1) + '" r="' + (o.r || 2.6) + '" fill="' + (o.col || 'var(--acc)') + '"/>') + '</svg>';
  }

  /* ---------- line chart (SVG, sized to container) ---------- */
  function chart(el, series, o) {
    o = o || {};
    const draw = () => {
      const W = el.clientWidth || 320, H = o.h || 170, pl = 34, pr = 10, pt = 10, pb = 22;
      let xs = [], ys = []; series.forEach(s => s.pts.forEach(p => { if (p[1] == null) return; xs.push(p[0]); ys.push(p[1]); }));
      if (!xs.length) { el.innerHTML = ''; return; }
      let x0 = o.x0 != null ? o.x0 : Math.min(...xs), x1 = o.x1 != null ? o.x1 : Math.max(...xs), y0 = o.y0 != null ? o.y0 : Math.min(0, ...ys), y1 = Math.max(...ys) * 1.06 || 1;
      if (o.y0 == null && Math.min(...ys) > 0 && o.tight) y0 = Math.min(...ys) - (y1 - Math.min(...ys)) * .1;
      if (x1 === x0) x1 = x0 + 1; if (y1 === y0) y1 = y0 + 1;
      const X = x => pl + (x - x0) / (x1 - x0) * (W - pl - pr), Y = y => pt + (1 - (y - y0) / (y1 - y0)) * (H - pt - pb);
      let g = '';
      for (let i = 0; i <= 4; i++) { const yv = y0 + (y1 - y0) * i / 4, yy = Y(yv); g += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + yy + '" y2="' + yy + '" stroke="var(--line)"/><text x="' + (pl - 6) + '" y="' + (yy + 3.5) + '" text-anchor="end">' + (o.fy ? o.fy(yv) : Math.round(yv)) + '</text>'; }
      for (let i = 0; i <= 4; i++) { const xv = x0 + (x1 - x0) * i / 4; g += '<text x="' + X(xv) + '" y="' + (H - 6) + '" text-anchor="middle">' + (o.fx ? o.fx(xv) : xv.toFixed(0)) + '</text>'; }
      (o.marks || []).forEach(m => { g += '<line x1="' + X(m.x) + '" x2="' + X(m.x) + '" y1="' + pt + '" y2="' + (H - pb) + '" stroke="var(--ink3)" stroke-dasharray="3 3"/>'; });
      series.forEach(s => {
        const P = s.pts.filter(p => p[1] != null && p[0] >= x0 && p[0] <= x1);
        if (P.length < 2) return;
        const d = 'M' + P.map(p => X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join('L');
        if (s.fill) g += '<path d="' + d + 'L' + X(P[P.length - 1][0]).toFixed(1) + ' ' + Y(y0) + 'L' + X(P[0][0]).toFixed(1) + ' ' + Y(y0) + 'Z" fill="' + s.col + '" opacity=".14"/>';
        g += '<path d="' + d + '" fill="none" stroke="' + s.col + '" stroke-width="' + (s.w || 2) + '" stroke-linejoin="round"' + (s.dash ? ' stroke-dasharray="' + s.dash + '"' : '') + '/>';
      });
      el.innerHTML = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" style="height:' + H + 'px">' + g + '</svg>';
    };
    draw();
    try { const ro = new ResizeObserver(() => draw()); ro.observe(el); } catch (e) { }
  }

  /* ---------- share cards (PNG via canvas) ---------- */
  function loadImg(src) { return new Promise(res => { if (!src) return res(null); const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; }); }
  async function card(o) {
    // o: {kick, title, sub, stats:[[v,l]], car, vid, poly, badge, foot}
    const W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
    c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
    const p = photoFor(o.car, o.vid); const img = await loadImg(p && p.src);
    const ph = 760;
    if (img) { const k = Math.max(W / img.width, ph / img.height); const iw = img.width * k, ih = img.height * k; c.drawImage(img, (W - iw) / 2, (ph - ih) / 2, iw, ih); }
    else { const g = c.createRadialGradient(W / 2, ph, 40, W / 2, ph * .7, W * .8); g.addColorStop(0, '#2a2e35'); g.addColorStop(1, '#050607'); c.fillStyle = g; c.fillRect(0, 0, W, ph); }
    if (o.poly) { const pts = D.geo.decode(o.poly); if (pts.length > 1) { const b = D.geo.bbox(pts), kx = Math.cos((b.s + b.n) / 2 * Math.PI / 180); const w = (b.e - b.w) * kx || 1e-6, h = (b.n - b.s) || 1e-6, sc = Math.min((W - 220) / w, (ph - 220) / h); const ox = (W - w * sc) / 2, oy = (ph - h * sc) / 2; if (img) { c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(0, 0, W, ph); } c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = 'rgba(59,130,255,.35)'; c.lineWidth = 26; c.beginPath(); pts.forEach((q, i) => { const x = ox + (q.lon - b.w) * kx * sc, y = oy + (b.n - q.lat) * sc; i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = 9; c.stroke(); } }
    const gr = c.createLinearGradient(0, ph - 320, 0, ph + 10); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, '#000'); c.fillStyle = gr; c.fillRect(0, ph - 320, W, 330);
    c.fillStyle = '#fff'; c.textBaseline = 'alphabetic';
    c.font = '600 30px "Saira Semi Condensed", sans-serif'; c.fillStyle = 'rgba(255,255,255,.9)'; c.fillText('D R I V E', 72, 100);
    if (o.badge) { c.font = '700 24px "Inter Tight", sans-serif'; const tw = c.measureText(o.badge).width; c.fillStyle = o.badgeCol || 'rgba(255,255,255,.14)'; rr(c, W - 72 - tw - 32, 66, tw + 32, 46, 10); c.fill(); c.fillStyle = o.badgeInk || '#fff'; c.fillText(o.badge, W - 72 - tw - 16, 98); }
    c.fillStyle = 'rgba(255,255,255,.65)'; c.font = '600 30px "Inter Tight", sans-serif'; c.fillText(o.kick || '', 72, ph + 30);
    c.fillStyle = '#fff'; c.font = '700 66px "Inter Tight", sans-serif'; wrap(c, o.title || '', 72, ph + 104, W - 144, 72, 2);
    c.fillStyle = 'rgba(255,255,255,.6)'; c.font = '500 30px "Inter Tight", sans-serif'; c.fillText(o.sub || '', 72, ph + 230);
    const st = o.stats || []; const cw = (W - 144) / Math.max(1, st.length);
    st.forEach((s, i) => { const x = 72 + i * cw; if (i) { c.fillStyle = 'rgba(255,255,255,.16)'; c.fillRect(x - 18, ph + 290, 2, 110); } c.fillStyle = '#fff'; c.font = '600 72px "Saira Semi Condensed", sans-serif'; c.fillText(s[0], x, ph + 360); c.fillStyle = 'rgba(255,255,255,.55)'; c.font = '600 26px "Inter Tight", sans-serif'; c.fillText(s[1], x, ph + 404); });
    c.fillStyle = 'rgba(255,255,255,.45)'; c.font = '500 22px "Inter Tight", sans-serif'; wrap(c, o.foot || '', 72, H - 70, W - 144, 28, 2);
    return cv.toDataURL('image/png');
  }
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function wrap(c, t, x, y, mw, lh, max) { const words = String(t).split(' '); let line = '', n = 0; for (let i = 0; i < words.length; i++) { const test = line ? line + ' ' + words[i] : words[i]; if (c.measureText(test).width > mw && line) { c.fillText(line, x, y + n * lh); line = words[i]; n++; if (n >= max) return; } else line = test; } c.fillText(line, x, y + n * lh); }
  async function shareCard(o) {
    const s = D.sheet({ title: 'Share', html: '<div class="skel" style="aspect-ratio:4/5"></div>' });
    let url; try { url = await card(o); } catch (e) { D.err('card', e); s.set('<p class="dim">Could not render the card.</p>'); return; }
    s.set('<img src="' + url + '" alt="Share card" style="width:100%;border-radius:14px"><p class="small dim" style="margin:12px 0">Press and hold the image to save or share it.</p>' + (navigator.share && window.self === window.top ? '<button class="btn block" id="shGo">' + D.ic('share') + 'Share…</button>' : ''));
    const b = s.body.querySelector('#shGo'); if (b) b.onclick = async () => { try { const blob = await (await fetch(url)).blob(); const f = new File([blob], 'drive.png', { type: 'image/png' }); if (navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f], title: o.title }); else await navigator.share({ title: o.title, text: o.sub }); } catch (e) { } };
  }

  /* image upload → resized JPEG data URL */
  function pickImage(max, cb) {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = () => { const f = inp.files[0]; if (!f) return; const fr = new FileReader(); fr.onload = () => { const im = new Image(); im.onload = () => { const k = Math.min(1, max / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); cb(c.toDataURL('image/jpeg', .82)); }; im.onerror = () => D.toast('That image could not be read', 'warn'); im.src = fr.result; }; fr.readAsDataURL(f); };
    inp.click();
  }
  function toggle(on, attrs) { return '<button class="tog' + (on ? ' on' : '') + '" role="switch" aria-checked="' + !!on + '" ' + (attrs || '') + '></button>'; }

  /* ---------- image crop editor: pick a photo, drag / pinch / slide to frame it ---------- */
  const BANNERS = { carbon: 'Carbon', sunset: 'Sunset', ocean: 'Ocean', green: 'Racing green', rosso: 'Rosso', violet: 'Midnight', gold: 'Gold', ice: 'Ice' };
  function bannerHTML(b, car, cls) {
    if (b && /^preset:[a-z]+$/.test(b) && BANNERS[b.slice(7)]) return '<div class="ph-img bnr g-' + b.slice(7) + ' ' + (cls || '') + '"><i class="bnl"></i></div>';
    if (b && (/^data:image\/(jpeg|png|webp);base64,/.test(b) || /^https:\/\//.test(b))) return '<div class="ph-img bnr ' + (cls || '') + '"><img src="' + esc(b) + '" alt="" decoding="async"></div>';
    return car ? carImg({ car, eager: true }) : '<div class="ph-img art"></div>';
  }
  function cropImage(o, cb) {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = () => {
      const f = inp.files[0]; if (!f) return;
      const url = URL.createObjectURL(f), im = new Image();
      im.onload = () => {
        // downscale huge camera photos once so dragging stays smooth
        const k = Math.min(1, 2400 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); cropEditor(c, o, cb);
      };
      im.onerror = () => { URL.revokeObjectURL(url); D.toast('That image could not be read', 'warn'); };
      im.src = url;
    };
    inp.click();
  }
  function cropEditor(src, o, cb) {
    const A = o.aspect || 1, ov = document.createElement('div');
    ov.className = 'crop'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = '<div class="crhd"><button class="crb" data-cx>Cancel</button><b>' + esc(o.title || 'Move and scale') + '</b><button class="crb ok" data-ok>Choose</button></div><div class="crst"><canvas></canvas><div class="crfr' + (o.round ? ' rd' : '') + '"></div></div><div class="crft"><div class="crz">' + D.ic('minus') + '<input type="range" min="1" max="5" step="0.01" value="1" aria-label="Zoom">' + D.ic('plus') + '</div><p>Drag to move · pinch or slide to zoom</p></div>';
    document.body.appendChild(ov);
    const st = ov.querySelector('.crst'), cv = st.querySelector('canvas'), fr = ov.querySelector('.crfr'), rg = ov.querySelector('input'), ctx = cv.getContext('2d');
    const iw = src.width, ih = src.height; let W, H, fw, fh, base, z = 1, x = 0, y = 0, dpr = Math.min(3, window.devicePixelRatio || 1);
    function layout() {
      W = st.clientWidth; H = st.clientHeight; cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
      fw = Math.min(W - 32, (H - 32) * A); fh = fw / A;
      Object.assign(fr.style, { width: fw + 'px', height: fh + 'px', left: (W - fw) / 2 + 'px', top: (H - fh) / 2 + 'px' });
      base = Math.max(fw / iw, fh / ih); clamp(); draw();
    }
    function clamp() { const s = base * z, mx = Math.max(0, (iw * s - fw) / 2), my = Math.max(0, (ih * s - fh) / 2); x = Math.max(-mx, Math.min(mx, x)); y = Math.max(-my, Math.min(my, y)); }
    function draw() { const s = base * z; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(src, W / 2 + x - iw * s / 2, H / 2 + y - ih * s / 2, iw * s, ih * s); }
    function zoomTo(nz) { const r = Math.max(1, Math.min(5, nz)) / z; x *= r; y *= r; z *= r; rg.value = z; clamp(); draw(); }
    const P = new Map(); let pinch = null;
    st.addEventListener('pointerdown', e => { st.setPointerCapture(e.pointerId); P.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (P.size === 2) { const [a, b] = [...P.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z }; } });
    st.addEventListener('pointermove', e => {
      const p = P.get(e.pointerId); if (!p) return;
      if (P.size === 1) { x += e.clientX - p.x; y += e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; clamp(); draw(); return; }
      p.x = e.clientX; p.y = e.clientY; const [a, b] = [...P.values()]; if (pinch) zoomTo(pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d);
    });
    const up = e => { P.delete(e.pointerId); if (P.size < 2) pinch = null; };
    st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
    st.addEventListener('wheel', e => { e.preventDefault(); zoomTo(z * (e.deltaY < 0 ? 1.08 : 0.93)); }, { passive: false });
    rg.oninput = () => zoomTo(+rg.value);
    const close = () => { window.removeEventListener('resize', layout); ov.remove(); };
    ov.querySelector('[data-cx]').onclick = close;
    ov.querySelector('[data-ok]').onclick = () => {
      const s = base * z, cx = iw / 2 - x / s, cy = ih / 2 - y / s, sw = fw / s, sh = fh / s;
      const [ow, oh] = o.out || [600, Math.round(600 / A)], c = document.createElement('canvas'); c.width = ow; c.height = oh;
      const cc = c.getContext('2d'); cc.imageSmoothingQuality = 'high'; cc.drawImage(src, cx - sw / 2, cy - sh / 2, sw, sh, 0, 0, ow, oh);
      close(); cb(c.toDataURL('image/jpeg', o.q || .84));
    };
    window.addEventListener('resize', layout); requestAnimationFrame(layout);
  }
  /* daily streak card (compact on the Drive tab) */
  function streakCard(k, compact) {
    const L = ['M', 'T', 'W', 'T', 'F', 'S', 'S'], d0 = new Date(); const lab = i => { const d = new Date(d0.getTime() - (6 - i) * 864e5); return L[(d.getDay() + 6) % 7]; };
    const sub = k.today ? (k.cur > 1 ? 'Driven today. See you tomorrow.' : 'Driven today. Drive tomorrow to start a streak.') : k.cur ? 'Drive today to keep it going' : 'Record a drive (½ mi or more) to start one';
    const dots = '<div class="skd">' + k.week.map((on, i) => '<span class="' + (on ? 'on' : '') + (i === 6 ? ' td' : '') + '"><i></i><small>' + lab(i) + '</small></span>').join('') + '</div>';
    return '<div class="streak' + (compact ? ' cmp' : '') + (k.cur ? ' hot' : '') + (k.atRisk ? ' risk' : '') + '"><div class="skf">' + D.ic('flame') + '</div><div class="grow"><b>' + (k.cur ? k.cur + '-day streak' : 'No streak yet') + '</b><span>' + sub + (k.best > k.cur && !compact ? ' · Best ' + k.best + ' days' : '') + '</span></div>' + dots + '</div>';
  }
  D.ui = { cropImage, bannerHTML, BANNERS, streakCard, push, pop, popAll, refreshPages, photoFor, carImg, imgFail, silHTML, silKind, logo, credit, avatar, routeSVG, chart, card, shareCard, pickImage, toggle, stack };
})(window.D);
