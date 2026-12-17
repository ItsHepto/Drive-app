/* DRIVE — geodesy helpers: distance, bearing, simplification, polyline coding, coverage cells */
(function (D) {
  'use strict';
  const R = 6371008.8, rad = Math.PI / 180;
  function dist(a, b) { // haversine, metres; a/b = {lat, lon}
    const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
    const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
  }
  function bearing(a, b) {
    const y = Math.sin((b.lon - a.lon) * rad) * Math.cos(b.lat * rad);
    const x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lon - a.lon) * rad);
    return (Math.atan2(y, x) / rad + 360) % 360;
  }
  function lerpPt(a, b, f) { return { lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f }; }
  function offset(p, dx, dy) { return { lat: p.lat + dy / 111320, lon: p.lon + dx / (111320 * Math.cos(p.lat * rad)) }; }
  function cardinal(deg) { return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((deg % 360) + 360) % 360 / 45) % 8]; }

  // Ramer–Douglas–Peucker on lat/lon using a local equirectangular projection
  function simplify(pts, tol) {
    if (pts.length < 3) return pts.slice();
    const lat0 = pts[0].lat * rad, kx = 111320 * Math.cos(lat0), ky = 111320;
    const P = pts.map(p => [p.lon * kx, p.lat * ky]);
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const st = [[0, pts.length - 1]];
    while (st.length) {
      const [i, j] = st.pop(); let md = 0, mi = -1;
      const ax = P[i][0], ay = P[i][1], bx = P[j][0], by = P[j][1], L = Math.hypot(bx - ax, by - ay) || 1e-9;
      for (let k = i + 1; k < j; k++) { const d = Math.abs((bx - ax) * (ay - P[k][1]) - (ax - P[k][0]) * (by - ay)) / L; if (d > md) { md = d; mi = k; } }
      if (md > tol && mi > 0) { keep[mi] = 1; st.push([i, mi], [mi, j]); }
    }
    return pts.filter((p, i) => keep[i]);
  }

  // Google encoded polyline (precision 5) — compact storage for routes
  function encode(pts) {
    let out = '', pl = 0, pn = 0;
    const enc = v => { v = v < 0 ? ~(v << 1) : v << 1; let s = ''; while (v >= 0x20) { s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
    pts.forEach(p => { const la = Math.round(p.lat * 1e5), lo = Math.round(p.lon * 1e5); out += enc(la - pl) + enc(lo - pn); pl = la; pn = lo; });
    return out;
  }
  function decode(str) {
    str = typeof str === 'string' ? str : '';
    const pts = []; let i = 0, la = 0, lo = 0;
    while (i < str.length) {
      for (const k of [0, 1]) {
        let sh = 0, r = 0, b; do { b = str.charCodeAt(i++) - 63; r |= (b & 0x1f) << sh; sh += 5; } while (b >= 0x20);
        const d = r & 1 ? ~(r >> 1) : r >> 1; if (k === 0) la += d; else lo += d;
      }
      pts.push({ lat: la / 1e5, lon: lo / 1e5 });
    }
    return pts;
  }
  function length(pts) { let s = 0; for (let i = 1; i < pts.length; i++) s += dist(pts[i - 1], pts[i]); return s; }
  function bbox(pts) {
    let a = 90, b = 180, c = -90, d = -180;
    pts.forEach(p => { a = Math.min(a, p.lat); b = Math.min(b, p.lon); c = Math.max(c, p.lat); d = Math.max(d, p.lon); });
    return { s: a, w: b, n: c, e: d };
  }
  // road coverage cells (~25 m) used for "newly discovered road" detection
  const CELL = 0.00022;
  function cellKey(p) { return Math.round(p.lat / CELL).toString(36) + '.' + Math.round(p.lon / (CELL / Math.cos(p.lat * rad))).toString(36); }
  function cellsAlong(a, b, fn) { // visit cells every ~10 m between two points
    const d = dist(a, b), n = Math.max(1, Math.ceil(d / 10));
    for (let i = 1; i <= n; i++) fn(cellKey(lerpPt(a, b, i / n)), d / n);
  }
  // distance from point to polyline (metres) + along-track position
  function nearestOnLine(p, line) {
    let best = { d: 1e12, i: 0, f: 0, along: 0 }, acc = 0;
    const kx = 111320 * Math.cos(p.lat * rad), ky = 111320;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i];
      const ax = (a.lon - p.lon) * kx, ay = (a.lat - p.lat) * ky, bx = (b.lon - p.lon) * kx, by = (b.lat - p.lat) * ky;
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9;
      const f = D.clamp(-(ax * dx + ay * dy) / L2, 0, 1);
      const d = Math.hypot(ax + dx * f, ay + dy * f), seg = Math.sqrt(L2);
      if (d < best.d) best = { d, i, f, along: acc + seg * f };
      acc += seg;
    }
    best.total = acc; return best;
  }
  D.geo = { dist, bearing, lerpPt, offset, cardinal, simplify, encode, decode, length, bbox, cellKey, cellsAlong, nearestOnLine, R };
})(window.D);
