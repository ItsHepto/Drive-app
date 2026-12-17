/* DRIVE — original procedural vehicle artwork (SVG side profiles, canvas sprites), emblems, medals, banners */
(function (D) {
  'use strict';
  function hexToRgb(h) { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function shade(h, a) { const [r, g, b] = hexToRgb(h); const f = a < 0 ? 0 : 255, t = Math.abs(a); return 'rgb(' + [r, g, b].map(c => Math.round(c + (f - c) * t)).join(',') + ')'; }
  function lum(h) { const [r, g, b] = hexToRgb(h); return (r * .299 + g * .587 + b * .114) / 255; }

  const BODIES = {
    mid: { b: 'M22 104C20 92 24 84 34 80L62 74C96 68 124 58 150 46C172 37 202 33 230 35C256 37 280 48 304 62L352 74C368 78 377 86 379 96L380 106C380 110 376 112 370 112L30 112C25 112 22 109 22 104Z', w: 'M156 50C176 41 202 38 226 40C246 42 262 50 278 61L264 64L168 63C160 63 153 57 156 50Z', wh: [92, 316], r: 24, intake: 'M118 80C134 73 150 71 162 72L160 92C146 90 132 90 118 92Z', hl: 'M352 78L374 84L372 88L356 86Z', tl: 'M24 86L40 82L40 88L24 92Z', sh: 'M40 84C120 74 230 66 370 84', wing: [26, 58, 70] },
    wedge: { b: 'M20 100L24 84L70 74L150 44L236 34L300 58L366 72L382 84L382 104L376 112L26 112Z', w: 'M156 48L234 38L288 61L168 64Z', wh: [94, 314], r: 25, intake: 'M114 82L162 70L160 94L118 94Z', hl: 'M348 74L378 84L376 88L352 82Z', tl: 'M22 86L44 80L44 86L22 92Z', sh: 'M30 88L200 70L376 86', wing: [24, 56, 66] },
    hyper: { b: 'M20 102C18 88 24 78 40 74L80 66C110 58 132 48 158 40C182 33 214 31 240 35C266 39 290 52 314 64L356 76C372 80 380 88 381 98L381 106C381 110 377 112 372 112L28 112C23 112 20 108 20 102Z', w: 'M164 46C186 37 214 35 238 38C258 41 274 50 290 61L274 64L174 63C166 63 160 54 164 46Z', wh: [92, 318], r: 25, cline: 'M136 50C158 66 160 90 140 110', hl: 'M354 80L376 88L374 92L356 88Z', tl: 'M22 88L46 84L46 90L22 94Z', sh: 'M40 86C130 76 240 70 372 88', wing: [24, 56, 64] },
    gt: { b: 'M20 98C20 86 26 78 40 74L82 66C110 52 140 40 172 38L210 38C236 40 256 52 276 64L350 72C368 74 378 82 380 94L380 104C380 109 376 112 370 112L28 112C23 112 20 106 20 98Z', w: 'M118 66C138 52 158 44 178 43L206 43C226 45 242 54 258 64Z', wh: [86, 312], r: 23, pillar: 192, hl: 'M350 76L376 84L374 89L352 82Z', tl: 'M22 84L44 78L44 85L22 90Z', sh: 'M34 84C140 70 260 68 372 84', wing: [26, 54, 62] },
    rear: { b: 'M22 100C20 84 30 72 52 64C80 52 110 40 150 36C180 33 204 36 224 44C246 54 262 64 290 70L350 78C368 82 378 88 380 98L380 106C380 110 376 112 370 112L28 112C24 112 22 106 22 100Z', w: 'M108 54C134 43 162 38 186 39C204 40 220 48 238 61L112 63C102 63 102 58 108 54Z', wh: [84, 312], r: 23, pillar: 176, hl: 'M352 82L374 88L372 93L354 88Z', tl: 'M24 84L50 76L50 82L24 90Z', sh: 'M34 86C150 70 270 74 372 90', wing: [30, 50, 56] },
    muscle: { sx: .95, b: 'M18 92L22 74L70 68C96 56 118 44 148 40L206 40C228 42 246 54 262 64L356 70C372 72 380 78 382 86L382 106C382 110 378 112 372 112L24 112C20 112 18 108 18 102Z', w: 'M104 64C124 52 140 45 156 45L204 45C222 47 236 56 248 64Z', wh: [82, 314], r: 24, pillar: 178, hl: 'M362 74L380 76L380 84L362 82Z', tl: 'M20 76L34 75L34 86L20 87Z', sh: 'M22 82C140 74 260 74 380 80', wing: [22, 62, 66] },
    sedan: { sx: .95, b: 'M18 96C18 84 24 76 36 72L74 68C104 50 132 40 168 38L230 38C254 40 274 52 292 64L352 70C370 72 380 80 382 92L382 106C382 110 378 112 372 112L24 112C20 112 18 106 18 96Z', w: 'M96 66C118 52 140 44 166 43L228 43C248 45 264 54 278 64Z', wh: [82, 312], r: 22, pillar: 188, door: 196, hl: 'M356 74L380 82L378 88L358 80Z', tl: 'M20 80L40 76L40 83L20 87Z', sh: 'M26 84C140 72 260 70 376 84', wing: [24, 60, 66] },
    fastback: { sx: .96, b: 'M18 94C18 84 24 78 36 74C70 64 110 46 160 38L230 38C254 40 274 52 292 64L352 70C370 72 380 80 382 92L382 106C382 110 378 112 372 112L24 112C20 112 18 106 18 94Z', w: 'M86 70C116 54 142 44 168 43L228 43C248 45 264 54 278 64Z', wh: [82, 312], r: 23, pillar: 190, door: 200, hl: 'M356 74L380 82L378 88L358 80Z', tl: 'M20 80L44 76L44 82L20 86Z', sh: 'M26 84C140 72 260 70 376 84', wing: [24, 62, 68] },
    wagon: { sx: .95, b: 'M16 102L18 76C20 62 30 50 48 46L230 40C254 42 274 52 292 64L352 70C370 72 380 80 382 92L382 106C382 110 378 112 372 112L22 112C18 112 16 108 16 102Z', w: 'M40 64C44 56 50 52 60 51L226 45C246 47 262 55 276 64Z', wh: [80, 312], r: 23, pillar: 184, pillar2: 96, door: 196, hl: 'M356 74L380 82L378 88L358 80Z', tl: 'M18 70L28 70L28 84L18 84Z', sh: 'M22 84C140 72 260 70 376 84', wing: [18, 44, 48] },
    hatch: { sx: .86, b: 'M24 104L26 80C30 62 40 50 58 46L206 42C232 44 252 54 272 66L346 74C364 76 376 84 378 94L378 106C378 110 374 112 368 112L30 112C26 112 24 108 24 104Z', w: 'M54 64C58 56 64 52 72 51L204 47C224 49 240 57 254 66Z', wh: [84, 300], r: 22, pillar: 168, pillar2: 90, door: 176, hl: 'M350 78L376 86L374 92L352 84Z', tl: 'M24 76L36 74L36 88L24 88Z', sh: 'M30 86C140 74 250 74 372 88', wing: [22, 58, 64] },
    suv: { sx: .9, b: 'M18 104L20 72C22 54 34 42 56 38L232 32C258 34 280 48 298 60L356 66C372 68 382 76 382 90L382 106C382 110 378 112 372 112L24 112C20 112 18 108 18 104Z', w: 'M40 60C44 50 52 45 64 44L228 38C250 40 266 50 282 61Z', wh: [82, 314], r: 26, pillar: 180, pillar2: 96, door: 190, hl: 'M354 70L382 78L380 84L356 76Z', tl: 'M20 66L32 66L32 82L20 82Z', sh: 'M22 82C140 68 260 66 378 80', wing: [20, 34, 38] },
    truck: { sx: .94, b: 'M18 106L18 62L196 60L204 32C206 28 210 26 216 26L276 26C284 26 288 30 292 36L304 58L366 62C376 63 382 70 382 80L382 106C382 110 378 112 372 112L24 112C20 112 18 110 18 106Z', w: 'M212 56L218 32L274 32C280 32 284 34 286 38L298 56Z', wh: [80, 318], r: 27, pillar: 250, door: 252, hl: 'M368 66L382 68L382 78L368 76Z', tl: 'M18 64L26 64L26 80L18 80Z', sh: 'M20 80L380 82', wing: [20, 40, 40] },
    box: { sx: .86, b: 'M22 106L22 48C22 40 26 36 34 36L250 34L262 36L280 58L360 62C372 62 378 66 378 74L378 106C378 110 374 112 370 112L26 112Z', w: 'M36 58L36 44L246 42L262 58Z', wh: [88, 304], r: 27, pillar: 150, pillar2: 90, door: 160, hl: 'M366 66L378 66L378 78L366 78Z', tl: 'M22 60L30 60L30 76L22 76Z', sh: 'M24 74L376 74', wing: [22, 32, 32] }
  };

  let uidN = 0;
  function spokes(style, cx, cy, r, col) {
    let s = '';
    if (style === 1) { // Y-spoke
      for (let i = 0; i < 5; i++) { const a = i * 72 * Math.PI / 180; const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; const a1 = a - .22, a2 = a + .22; s += '<path d="M' + cx + ' ' + cy + 'L' + (cx + Math.cos(a) * r * .5) + ' ' + (cy + Math.sin(a) * r * .5) + 'L' + (cx + Math.cos(a1) * r) + ' ' + (cy + Math.sin(a1) * r) + 'M' + (cx + Math.cos(a) * r * .5) + ' ' + (cy + Math.sin(a) * r * .5) + 'L' + (cx + Math.cos(a2) * r) + ' ' + (cy + Math.sin(a2) * r) + '" stroke="' + col + '" stroke-width="2.6" fill="none"/>'; }
    } else if (style === 2) { // mesh
      for (let i = 0; i < 14; i++) { const a = i * Math.PI / 7; s += '<path d="M' + (cx + Math.cos(a) * r * .25) + ' ' + (cy + Math.sin(a) * r * .25) + 'Q' + (cx + Math.cos(a + .5) * r * .7) + ' ' + (cy + Math.sin(a + .5) * r * .7) + ' ' + (cx + Math.cos(a + .3) * r) + ' ' + (cy + Math.sin(a + .3) * r) + '" stroke="' + col + '" stroke-width="1.3" fill="none"/>'; }
    } else if (style === 3) { // turbine
      for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5; s += '<path d="M' + (cx + Math.cos(a) * r * .3) + ' ' + (cy + Math.sin(a) * r * .3) + 'Q' + (cx + Math.cos(a + .35) * r * .75) + ' ' + (cy + Math.sin(a + .35) * r * .75) + ' ' + (cx + Math.cos(a + .6) * r) + ' ' + (cy + Math.sin(a + .6) * r) + '" stroke="' + col + '" stroke-width="3" fill="none"/>'; }
    } else if (style === 4) { // center-lock 10 thin
      for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5; s += '<line x1="' + cx + '" y1="' + cy + '" x2="' + (cx + Math.cos(a) * r) + '" y2="' + (cy + Math.sin(a) * r) + '" stroke="' + col + '" stroke-width="2"/>'; }
    } else { // five-spoke
      for (let i = 0; i < 5; i++) { const a = i * 72 * Math.PI / 180 - Math.PI / 2; const p = [a - .17, a + .17].map(b => [cx + Math.cos(b) * r, cy + Math.sin(b) * r]); s += '<path d="M' + (cx + Math.cos(a - .5) * r * .25) + ' ' + (cy + Math.sin(a - .5) * r * .25) + 'L' + p[0][0] + ' ' + p[0][1] + 'L' + p[1][0] + ' ' + p[1][1] + 'L' + (cx + Math.cos(a + .5) * r * .25) + ' ' + (cy + Math.sin(a + .5) * r * .25) + 'Z" fill="' + col + '"/>'; }
    }
    return s;
  }
  function wheel(cx, cy, r, cu, id) {
    const rim = r * .72, wc = cu.wheelCol || '#c9ccd1', cal = cu.caliper || '#4d5158';
    return '<g>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r + 2.5) + '" fill="#050506"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="#121214"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r - 1.2) + '" fill="none" stroke="#1d1d20" stroke-width="1.2"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + rim + '" fill="#1a1b1e"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + (rim * .82) + '" fill="#2a2c30"/>' +
      '<path d="M' + (cx - rim * .72) + ' ' + (cy - rim * .12) + 'A' + rim * .74 + ' ' + rim * .74 + ' 0 0 1 ' + (cx - rim * .1) + ' ' + (cy - rim * .72) + '" stroke="' + cal + '" stroke-width="' + rim * .24 + '" fill="none" stroke-linecap="round"/>' +
      spokes(cu.wheel | 0, cx, cy, rim * .96, wc) +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + rim + '" fill="none" stroke="' + wc + '" stroke-width="1.8"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + (rim * .2) + '" fill="' + wc + '"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + (rim * .08) + '" fill="#111"/>' +
      '</g>';
  }

  /* Side-profile SVG. cu = customisation {paint, wheel, wheelCol, caliper, tint, kit} */
  function carSVG(v, cu, opts) {
    cu = Object.assign({ paint: v.color || '#9ea3a8', wheel: 0, wheelCol: '#c9ccd1', caliper: '#4d5158', tint: 1, kit: 0 }, cu || {});
    opts = opts || {};
    const B = BODIES[v.body] || BODIES.sedan; const id = 'c' + (++uidN);
    const p = cu.paint, dark = lum(p) < .25;
    const tintA = [.55, .72, .86, .95][cu.tint | 0] || .72;
    const wantWing = cu.kit === 3 || (cu.kit == null && /gt3rs|sto|wrxsti|evo|ctr/.test(v.id)) || (cu.kit === 0 && /gt3rs|sto|wrxsti|evo-x|ctr|jesko/.test(v.id));
    let s = '<svg class="carart" viewBox="0 0 400 140" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="' + D.esc(v.name) + ' illustration">' +
      '<defs>' +
      '<linearGradient id="' + id + 'p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + shade(p, dark ? .32 : .38) + '"/><stop offset=".38" stop-color="' + p + '"/><stop offset=".62" stop-color="' + shade(p, -.18) + '"/><stop offset="1" stop-color="' + shade(p, -.62) + '"/></linearGradient>' +
      '<linearGradient id="' + id + 'g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5b6a7c" stop-opacity="' + (1 - tintA * .6) + '"/><stop offset=".5" stop-color="#121820"/><stop offset="1" stop-color="#05070a"/></linearGradient>' +
      '<linearGradient id="' + id + 'h" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".55" stop-color="#fff" stop-opacity=".42"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
      '<radialGradient id="' + id + 's" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#000" stop-opacity=".75"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>' +
      '<clipPath id="' + id + 'c"><path d="' + B.b + '"/></clipPath>' +
      '</defs>' +
      '<ellipse cx="200" cy="129" rx="' + (196 * (B.sx || 1)) + '" ry="9" fill="url(#' + id + 's)"/><g transform="translate(200 0) scale(' + (B.sx || 1) + ' 1) translate(-200 0)">';
    // wing (behind body)
    if (wantWing) { const [x, y1, y2] = B.wing; s += '<path d="M' + (x + 14) + ' ' + (y2 + 10) + 'L' + (x + 18) + ' ' + (y1 + 2) + 'M' + (x + 40) + ' ' + (y2 + 10) + 'L' + (x + 40) + ' ' + (y1 + 2) + '" stroke="#2a2c30" stroke-width="3"/><path d="M' + (x - 6) + ' ' + (y1 - 2) + 'L' + (x + 56) + ' ' + (y1 - 6) + 'L' + (x + 56) + ' ' + y1 + 'L' + (x - 6) + ' ' + (y1 + 4) + 'Z" fill="' + (cu.kit === 3 ? '#16171a' : shade(p, -.35)) + '"/>'; }
    s += '<path d="' + B.b + '" fill="url(#' + id + 'p)"/>' +
      '<g clip-path="url(#' + id + 'c)">' +
      '<path d="' + B.sh + '" stroke="' + shade(p, .5) + '" stroke-opacity=".55" stroke-width="1.4" fill="none"/>' +
      '<rect x="0" y="96" width="400" height="20" fill="#000" opacity=".28"/>' +
      (B.intake ? '<path d="' + B.intake + '" fill="#0b0c0e" opacity=".85"/>' : '') +
      (B.cline ? '<path d="' + B.cline + '" stroke="' + shade(p, -.45) + '" stroke-width="7" fill="none" opacity=".75"/>' : '') +
      (B.door ? '<path d="M' + B.door + ' 62L' + (B.door - 4) + ' 104" stroke="#000" stroke-opacity=".35" stroke-width="1"/>' : '') +
      '</g>' +
      '<path d="' + B.w + '" fill="url(#' + id + 'g)"/>' +
      '<path d="' + B.w + '" fill="url(#' + id + 'h)" opacity=".35"/>' +
      (B.pillar ? '<rect x="' + B.pillar + '" y="38" width="5" height="30" fill="' + shade(p, -.55) + '"/>' : '') +
      (B.pillar2 ? '<rect x="' + B.pillar2 + '" y="40" width="4" height="28" fill="' + shade(p, -.55) + '"/>' : '') +
      '<path d="' + B.hl + '" fill="#eef4ff"/><path d="' + B.hl + '" fill="none" stroke="#9ccaff" stroke-width=".8" opacity=".8"/>' +
      '<path d="' + B.tl + '" fill="#e0121e"/>';
    // kits: splitter + skirt
    if (cu.kit >= 1) {
      s += '<path d="M330 111L384 109L384 113L330 115Z" fill="#111214"/><path d="M' + (B.wh[0] + B.r + 6) + ' 112L' + (B.wh[1] - B.r - 6) + ' 112L' + (B.wh[1] - B.r - 6) + ' 116L' + (B.wh[0] + B.r + 6) + ' 116Z" fill="#111214"/>';
      if (cu.kit >= 2) s += '<path d="M16 110L50 110L46 116L20 116Z" fill="#111214"/>';
    }
    s += '</g>';
    const WX = B.wh.map(x => 200 + (x - 200) * (B.sx || 1));
    // arches + wheels
    WX.forEach(x => { s += '<path d="M' + (x - B.r - 7) + ' 112A' + (B.r + 7) + ' ' + (B.r + 7) + ' 0 0 1 ' + (x + B.r + 7) + ' 112Z" fill="#070708"/>'; });
    WX.forEach(x => { s += wheel(x, 128 - B.r, B.r, cu, id); });
    if (opts.plate) s += '<rect x="368" y="92" width="14" height="7" rx="1" fill="#e9eaee" opacity=".8"/>';
    s += '</svg>';
    return s;
  }

  /* Canvas sprites */
  function topSprite(ctx, x, y, ang, col, len, wid, ghost, brake) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    const L = len, W = wid;
    ctx.globalAlpha = ghost ? .45 : 1;
    ctx.fillStyle = 'rgba(0,0,0,.35)'; rr(ctx, -L / 2 + 1, -W / 2 + 1.5, L, W, W * .35); ctx.fill();
    ctx.fillStyle = col; rr(ctx, -L / 2, -W / 2, L, W, W * .35); ctx.fill();
    ctx.fillStyle = 'rgba(10,14,20,.9)'; rr(ctx, -L * .12, -W * .38, L * .36, W * .76, W * .2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(-L * .42, -W * .5, L * .8, W * .12);
    ctx.fillStyle = '#fff'; ctx.fillRect(L / 2 - 2, -W * .42, 2, W * .22); ctx.fillRect(L / 2 - 2, W * .2, 2, W * .22);
    ctx.fillStyle = brake ? '#ff2a2a' : '#a0141c'; ctx.fillRect(-L / 2, -W * .42, 2, W * .22); ctx.fillRect(-L / 2, W * .2, 2, W * .22);
    ctx.restore();
  }
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  // rear view sprite: x,y = bottom centre; w = width in px
  function rearSprite(ctx, x, y, w, col, brake, body, roll) {
    const h = w * (body === 'suv' || body === 'box' ? .78 : body === 'hatch' || body === 'wagon' ? .62 : .5);
    ctx.save(); ctx.translate(x, y); ctx.rotate(roll || 0);
    ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.ellipse(0, 0, w * .56, w * .07, 0, 0, Math.PI * 2); ctx.fill();
    // tyres
    ctx.fillStyle = '#0a0a0b'; ctx.fillRect(-w * .47, -h * .26, w * .16, h * .26); ctx.fillRect(w * .31, -h * .26, w * .16, h * .26);
    // body
    const g = ctx.createLinearGradient(0, -h, 0, 0); g.addColorStop(0, shade(col, .25)); g.addColorStop(.5, col); g.addColorStop(1, shade(col, -.55));
    ctx.fillStyle = g; ctx.beginPath();
    ctx.moveTo(-w * .5, -h * .14); ctx.lineTo(-w * .49, -h * .52); ctx.quadraticCurveTo(-w * .46, -h * .66, -w * .3, -h * .7);
    ctx.lineTo(-w * .26, -h * .98); ctx.quadraticCurveTo(0, -h * 1.04, w * .26, -h * .98); ctx.lineTo(w * .3, -h * .7);
    ctx.quadraticCurveTo(w * .46, -h * .66, w * .49, -h * .52); ctx.lineTo(w * .5, -h * .14); ctx.closePath(); ctx.fill();
    // glass
    ctx.fillStyle = 'rgba(12,16,22,.92)'; ctx.beginPath(); ctx.moveTo(-w * .27, -h * .72); ctx.lineTo(-w * .22, -h * .94); ctx.quadraticCurveTo(0, -h * .99, w * .22, -h * .94); ctx.lineTo(w * .27, -h * .72); ctx.closePath(); ctx.fill();
    // lights
    ctx.fillStyle = brake ? '#ff3030' : '#8a1018';
    if (brake) { ctx.shadowColor = '#ff2020'; ctx.shadowBlur = w * .25; }
    ctx.fillRect(-w * .47, -h * .56, w * .3, h * .07); ctx.fillRect(w * .17, -h * .56, w * .3, h * .07);
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(-w * .36, -h * .26, w * .72, h * .12);
    ctx.fillStyle = '#d9dbe0'; ctx.fillRect(-w * .08, -h * .42, w * .16, h * .08);
    ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(-w * .26, -h * .18, w * .035, 0, 7); ctx.arc(w * .26, -h * .18, w * .035, 0, 7); ctx.fill();
    ctx.restore();
  }

  /* emblem (club logos) */
  function emblem(shape, col, text, size) {
    const t = D.esc((text || '').slice(0, 3).toUpperCase());
    const sh = shape === 'shield' ? '<path d="M50 6 88 18v30c0 24-16 40-38 46C28 88 12 72 12 48V18z"/>' : shape === 'hex' ? '<path d="M50 5 89 27v46L50 95 11 73V27z"/>' : '<circle cx="50" cy="50" r="44"/>';
    return '<svg class="emblem" viewBox="0 0 100 100" ' + (size ? 'style="width:' + size + 'px;height:' + size + 'px"' : '') + '><g fill="#0d0e11" stroke="' + col + '" stroke-width="4">' + sh + '</g><g fill="none" stroke="' + col + '" stroke-opacity=".35" stroke-width="1.5" transform="translate(50 50) scale(.82) translate(-50 -50)">' + sh + '</g><text x="50" y="' + (shape === 'shield' ? 56 : 59) + '" text-anchor="middle" font-family="Saira Semi Condensed,Inter Tight,sans-serif" font-weight="700" font-size="' + (t.length > 2 ? 24 : 30) + '" fill="' + col + '" letter-spacing="2">' + t + '</text></svg>';
  }
  /* achievement medal */
  function medal(a, unlocked, big) {
    const col = a.dom === 'r' ? '#33d17a' : a.dom === 'v' ? '#2f7dff' : '#d0d4da';
    const icon = D.ic(a.icon).replace('<svg ', '<svg x="31" y="31" width="38" height="38" ');
    return '<svg viewBox="0 0 100 100"' + (big ? ' class="medal"' : '') + '><defs><linearGradient id="md' + a.id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + (unlocked ? col : '#555') + '"/><stop offset="1" stop-color="' + (unlocked ? shade(col.length === 7 ? col : '#2f7dff', -.6) : '#222') + '"/></linearGradient></defs>' +
      '<path d="M50 4 88 26v48L50 96 12 74V26z" fill="url(#md' + a.id + ')"/><path d="M50 12 81 30v40L50 88 19 70V30z" fill="#0b0c0f" stroke="rgba(255,255,255,.15)"/><g color="' + (unlocked ? '#fff' : '#777') + '">' + icon + '</g></svg>';
  }
  function bannerSVG(b) {
    const id = 'bn' + (++uidN);
    let extra = '';
    if (b.grid) for (let i = 0; i < 14; i++) extra += '<line x1="' + (i * 32) + '" y1="132" x2="' + (200 + (i - 7) * 70) + '" y2="0" stroke="#2f7dff" stroke-opacity=".18"/>';
    if (b.stripe) extra += '<path d="M-10 110 L420 40 L420 52 L-10 122Z" fill="' + b.stripe + '" opacity=".55"/><path d="M-10 124 L420 54 L420 58 L-10 128Z" fill="' + b.stripe + '" opacity=".3"/>';
    if (b.wave) extra += '<path d="M0 90 C60 70 120 110 200 88 S340 70 400 86 V132 H0Z" fill="#1b5f88" opacity=".35"/><path d="M0 104 C80 90 140 120 220 104 S340 90 400 102 V132 H0Z" fill="#1b5f88" opacity=".35"/>';
    if (b.dots) for (let i = 0; i < 26; i++) extra += '<circle cx="' + (i * 16 + 6) + '" cy="' + (96 - i * 1.6) + '" r="2.2" fill="' + (i % 2 ? '#ff3d3d' : '#ffe9a8') + '" opacity=".8"/>';
    return '<svg viewBox="0 0 400 132" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + b.a + '"/><stop offset="1" stop-color="' + b.b + '"/></linearGradient></defs><rect width="400" height="132" fill="url(#' + id + ')"/>' + extra + '</svg>';
  }
  function avatar(name, col, cls) {
    const ini = (name || 'D').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
    return '<div class="av ' + (cls || '') + '" style="background:linear-gradient(140deg,' + col + ',' + shade(col, -.55) + ')">' + D.esc(ini) + '</div>';
  }
  /* "photograph" — car on an atmospheric backdrop, generated for posts */
  function scene(v, seed, cu) {
    const r = D.rng(seed); const kinds = [['#1b2a3d', '#05070a', '#f5b36b'], ['#3a2a3d', '#0b0710', '#ff7a59'], ['#1c2b24', '#060a08', '#c8e0a8'], ['#2c2f36', '#0a0b0d', '#e9ecef']];
    const k = kinds[Math.floor(r() * kinds.length)]; const id = 'sc' + (++uidN);
    let hills = ''; for (let i = 0; i < 3; i++) { const y = 70 + i * 14; hills += '<path d="M0 ' + y + ' Q100 ' + (y - 20 - r() * 20) + ' 200 ' + y + ' T400 ' + (y - 6) + ' V250 H0Z" fill="#000" opacity="' + (.25 + i * .15) + '"/>'; }
    return '<svg viewBox="0 0 400 250" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + k[0] + '"/><stop offset=".55" stop-color="' + k[1] + '"/></linearGradient><radialGradient id="' + id + 'l" cx=".7" cy=".3" r=".5"><stop offset="0" stop-color="' + k[2] + '" stop-opacity=".55"/><stop offset="1" stop-color="' + k[2] + '" stop-opacity="0"/></radialGradient></defs><rect width="400" height="250" fill="url(#' + id + ')"/><rect width="400" height="250" fill="url(#' + id + 'l)"/>' + hills + '<rect y="186" width="400" height="64" fill="#0a0a0b"/><path d="M0 200 H400" stroke="#fff" stroke-opacity=".06"/><g transform="translate(20 92) scale(.9)">' + carSVG(v, cu).replace('<svg ', '<svg width="400" height="140" ') + '</g></svg>';
  }

  D.art = { carSVG, topSprite, rearSprite, emblem, medal, bannerSVG, avatar, scene, shade, lum, rr };
})(window.D);
