/* DRIVE — Simulated open world ("Calder", a fictional region). Deterministic from a seed.
 * Units: metres. x east, y south. Roads are polylines on a graph; discovery is by ~250 m segments.
 */
(function (D) {
  'use strict';
  const SEED = 7311, W = 30000, H = 30000, SEGLEN = 250;
  const r = D.rng(SEED);
  const rnd = (a, b) => a + (b - a) * r();

  // coastline: sea east of coastX(y)
  const coastX = y => 24500 + Math.sin(y / 3100) * 1300 + Math.sin(y / 1200 + 1) * 450 + (y > 19000 ? -(y - 19000) * .25 : 0);
  const lake = { x: 12500, y: 9000, rx: 2600, ry: 1500 };
  const inLake = (x, y) => ((x - lake.x) / lake.rx) ** 2 + ((y - lake.y) / lake.ry) ** 2 < 1;
  const inSea = (x, y) => x > coastX(y);

  const REGIONS = [
    { id: 'calder', name: 'Calder Coast', x: 22000, y: 15000, col: '#3cc8f0' },
    { id: 'north', name: 'Northfield Hills', x: 8000, y: 4500, col: '#7cd17a' },
    { id: 'lakes', name: 'Lakes District', x: 14000, y: 11000, col: '#5aa0ff' },
    { id: 'metro', name: 'Metro Valley', x: 9000, y: 19000, col: '#e7c46b' },
    { id: 'pine', name: 'Pine Ridge', x: 6000, y: 27000, col: '#ff8a5a' }
  ];
  const regionAt = (x, y) => { let b = 0, bd = 1e18; REGIONS.forEach((g, i) => { const d = (x - g.x) ** 2 + (y - g.y) ** 2; if (d < bd) { bd = d; b = i; } }); return b; };

  const TOWNN = ['Port Calder', 'Halden', 'Wexley', 'Stonebridge', 'Corran Bay', 'Elmsworth', 'Fairhaven', 'Brackett Falls', 'Merrow', 'Ashcombe', 'Tilden Cross', 'Ravensmoor', 'Kestrel Point', 'Oakhurst', 'Lowell Mills', 'Greyhaven', 'Sutter Ridge', 'Penmarch', 'Briar Glen', 'Northgate', 'Dunmore', 'Cobble Hill', 'Lantern Cove', 'Westbury'];
  const CITIES = [{ n: 'Calder City', x: 19500, y: 15500 }, { n: 'Metro Valley', x: 9000, y: 18500 }, { n: 'Northfield', x: 7500, y: 5200 }];

  // ---- nodes ----
  const nodes = []; const edges = [];
  const addNode = (x, y, o) => { const n = Object.assign({ id: nodes.length, x, y, e: [] }, o || {}); nodes.push(n); return n; };
  const towns = [];
  CITIES.forEach(c => { const n = addNode(c.x, c.y, { town: true, city: true, name: c.n }); towns.push(n); });
  let tries = 0;
  while (towns.length < 3 + TOWNN.length && tries < 4000) {
    tries++;
    const x = rnd(1500, W - 1500), y = rnd(1500, H - 1500);
    if (inSea(x - 600, y) || inLake(x, y) || inLake(x + 800, y) || inLake(x - 800, y)) continue;
    if (towns.some(t => Math.hypot(t.x - x, t.y - y) < (t.city ? 4200 : 3300))) continue;
    towns.push(addNode(x, y, { town: true, name: TOWNN[towns.length - 3] }));
  }
  towns.forEach(t => t.region = regionAt(t.x, t.y));

  // ---- edges between towns (MST + nearest neighbours) ----
  const pairKey = (a, b) => a < b ? a + '-' + b : b + '-' + a;
  const linked = new Set();
  const cand = [];
  for (let i = 0; i < towns.length; i++) for (let j = i + 1; j < towns.length; j++) cand.push([Math.hypot(towns[i].x - towns[j].x, towns[i].y - towns[j].y), i, j]);
  cand.sort((a, b) => a[0] - b[0]);
  const par = towns.map((_, i) => i); const f = i => par[i] === i ? i : (par[i] = f(par[i]));
  const links = [];
  cand.forEach(([d, i, j]) => { if (f(i) !== f(j)) { par[f(i)] = f(j); links.push([i, j, 'mst']); linked.add(pairKey(i, j)); } });
  towns.forEach((t, i) => {
    const near = cand.filter(c => c[1] === i || c[2] === i).slice(0, 4);
    near.forEach(([d, a, b]) => { const k = pairKey(a, b); if (!linked.has(k) && d < 7500 && r() < .62) { linked.add(k); links.push([a, b, 'nn']); } });
  });

  [[0, 1], [1, 2], [0, 2]].forEach(([i, j]) => { const k = pairKey(i, j); if (!linked.has(k)) { linked.add(k); links.push([i, j, 'hw']); } });

  const ROADNAMES = { highway: ['Highway 1', 'Highway 7', 'Highway 9', 'Highway 12'], arterial: ['Route 4', 'Route 11', 'Route 15', 'Route 22', 'Route 31', 'Route 40', 'Route 44', 'Route 52', 'Route 63', 'Route 71'], scenic: ['Ridgeline Drive', 'Lighthouse Road', 'Pine Hollow Road', 'Shoreline Way', 'Old Mill Pass', 'Hawk Ridge Road', 'Cedar Switchbacks', 'Lakeshore Drive', 'Quarry Loop'], local: ['Elm Street', 'Maple Avenue', 'Church Street', 'Harbor Street', 'Mill Road', 'Oak Lane', 'Station Road', 'High Street', 'Market Street', 'Bridge Street', 'Park Avenue', 'School Lane'] };
  const nameIdx = { highway: 0, arterial: 0, scenic: 0, local: 0 };
  const nextName = t => { const L = ROADNAMES[t]; return L[nameIdx[t]++ % L.length]; };
  const LIMIT = { highway: 65, arterial: 50, scenic: 45, local: 30 }; // mph

  function makePolyline(a, b, wig, step) {
    const pts = [[a.x, a.y]];
    const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy);
    const nx = -dy / L, ny = dx / L;
    const n = Math.max(2, Math.round(L / step));
    const ph1 = rnd(0, 6.28), ph2 = rnd(0, 6.28), f1 = rnd(1, 2.4), f2 = rnd(3, 6);
    for (let i = 1; i < n; i++) {
      const t = i / n, env = Math.sin(t * Math.PI);
      let off = (Math.sin(t * Math.PI * f1 + ph1) * .65 + Math.sin(t * Math.PI * f2 + ph2) * .35) * wig * env;
      let x = a.x + dx * t + nx * off, y = a.y + dy * t + ny * off;
      if (inLake(x, y)) { const ang = Math.atan2(y - lake.y, x - lake.x); x = lake.x + Math.cos(ang) * lake.rx * 1.08; y = lake.y + Math.sin(ang) * lake.ry * 1.12; }
      if (inSea(x + 150, y)) x = coastX(y) - 250;
      pts.push([x, y]);
    }
    pts.push([b.x, b.y]);
    return pts;
  }
  // Chaikin smoothing + resample to ~20m spacing
  function smooth(pts, it) {
    for (let k = 0; k < it; k++) { const o = [pts[0]]; for (let i = 0; i < pts.length - 1; i++) { const p = pts[i], q = pts[i + 1]; o.push([p[0] * .75 + q[0] * .25, p[1] * .75 + q[1] * .25], [p[0] * .25 + q[0] * .75, p[1] * .25 + q[1] * .75]); } o.push(pts[pts.length - 1]); pts = o; }
    return pts;
  }
  function resample(pts, sp) {
    const o = [pts[0]]; let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      let [x0, y0] = pts[i - 1]; const [x1, y1] = pts[i]; let d = Math.hypot(x1 - x0, y1 - y0);
      while (acc + d >= sp) { const t = (sp - acc) / d; x0 = x0 + (x1 - x0) * t; y0 = y0 + (y1 - y0) * t; o.push([x0, y0]); d = Math.hypot(x1 - x0, y1 - y0); acc = 0; }
      acc += d;
    }
    const last = pts[pts.length - 1]; const pl = o[o.length - 1]; if (Math.hypot(last[0] - pl[0], last[1] - pl[1]) > sp * .3) o.push(last); else o[o.length - 1] = last;
    return o;
  }
  function addEdge(a, b, type, pts, name) {
    pts = resample(smooth(pts, type === 'local' ? 0 : 3), 20);
    const e = { id: edges.length, a: a.id, b: b.id, type, name: name || nextName(type), pts, limit: LIMIT[type] };
    // cumulative length & curvature radius per point
    const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    e.cum = cum; e.len = cum[cum.length - 1];
    const rad = new Float32Array(pts.length).fill(9999);
    for (let i = 1; i < pts.length - 1; i++) {
      const a1 = Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]), a2 = Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]);
      let da = Math.abs(a2 - a1); if (da > Math.PI) da = 2 * Math.PI - da;
      rad[i] = da < 1e-4 ? 9999 : (cum[i + 1] - cum[i - 1]) / 2 / da;
    }
    // smooth radius
    const rs = new Float32Array(pts.length); for (let i = 0; i < pts.length; i++) { let m = 9999; for (let k = -2; k <= 2; k++) { const j = i + k; if (j >= 0 && j < pts.length) m = Math.min(m, rad[j]); } rs[i] = m; }
    e.rad = rs;
    e.region = regionAt(pts[Math.floor(pts.length / 2)][0], pts[Math.floor(pts.length / 2)][1]);
    edges.push(e); a.e.push(e.id); b.e.push(e.id);
    return e;
  }

  links.forEach(([i, j]) => {
    const A = towns[i], B = towns[j];
    let type = A.city && B.city ? 'highway' : (A.city || B.city) && r() < .5 ? 'arterial' : 'arterial';
    const midx = (A.x + B.x) / 2, midy = (A.y + B.y) / 2, rg = regionAt(midx, midy);
    if (type !== 'highway' && (rg === 1 || rg === 4 || (rg === 0 && midx > 21000)) && r() < .55) type = 'scenic';
    const L = Math.hypot(A.x - B.x, A.y - B.y);
    const wig = type === 'highway' ? L * .05 : type === 'scenic' ? Math.min(900, L * .16) : L * .09;
    const step = type === 'scenic' ? 260 : 700;
    let pts = makePolyline(A, B, wig, step);
    if (type === 'scenic') { // extra twist
      pts = pts.map((p, k) => k === 0 || k === pts.length - 1 ? p : [p[0] + rnd(-140, 140), p[1] + rnd(-140, 140)]);
    }
    addEdge(A, B, type, pts);
  });

  // Coast road (scenic) along the shoreline through coastal towns
  (function () {
    const coastal = towns.filter(t => coastX(t.y) - t.x < 5200).sort((a, b) => a.y - b.y);
    for (let i = 0; i < coastal.length - 1; i++) {
      const A = coastal[i], B = coastal[i + 1];
      if (linked.has(pairKey(towns.indexOf(A), towns.indexOf(B)))) continue;
      const pts = [[A.x, A.y]]; const n = Math.max(3, Math.round(Math.abs(B.y - A.y) / 300));
      for (let k = 1; k < n; k++) { const y = A.y + (B.y - A.y) * k / n; pts.push([coastX(y) - 420 - Math.sin(y / 500) * 160, y]); }
      pts.push([B.x, B.y]);
      addEdge(A, B, 'scenic', pts, 'Shoreline Way').coast = true;
    }
  })();

  // City grids: local streets
  towns.filter(t => t.city).forEach(c => {
    const g = 5, sp = 340, grid = [];
    for (let i = 0; i < g; i++) { grid.push([]); for (let j = 0; j < g; j++) { const x = c.x + (j - 2) * sp, y = c.y + (i - 2) * sp; grid[i].push(i === 2 && j === 2 ? c : addNode(x, y, { street: true })); } }
    const ns = ['Market Street', 'High Street', 'Park Avenue', 'Station Road', 'Bridge Street'], ew = ['1st Avenue', '2nd Avenue', 'Center Street', '4th Avenue', '5th Avenue'];
    for (let i = 0; i < g; i++) for (let j = 0; j < g; j++) {
      if (j < g - 1) addEdge(grid[i][j], grid[i][j + 1], 'local', [[grid[i][j].x, grid[i][j].y], [grid[i][j + 1].x, grid[i][j + 1].y]], ew[i]);
      if (i < g - 1) addEdge(grid[i][j], grid[i + 1][j], 'local', [[grid[i][j].x, grid[i][j].y], [grid[i + 1][j].x, grid[i + 1][j].y]], ns[j]);
    }
  });
  // Small-town loops: a local loop near each non-city town
  towns.filter(t => !t.city).forEach((t, k) => {
    if (k % 2) return;
    const a = rnd(0, 6.28), R = 700;
    const p1 = addNode(t.x + Math.cos(a) * R, t.y + Math.sin(a) * R, { street: true });
    if (inSea(p1.x + 200, p1.y) || inLake(p1.x, p1.y)) { p1.x = t.x - Math.cos(a) * R; p1.y = t.y - Math.sin(a) * R; }
    addEdge(t, p1, 'local', [[t.x, t.y], [(t.x + p1.x) / 2 + rnd(-120, 120), (t.y + p1.y) / 2 + rnd(-120, 120)], [p1.x, p1.y]], ROADNAMES.local[k % ROADNAMES.local.length]);
  });

  // ---- Points of interest (spur nodes) ----
  const POIT = [
    ['viewpoint', 'Viewpoint', 'mountain'], ['coffee', 'Coffee stop', 'coffee'], ['museum', 'Auto museum', 'museum'], ['circuit', 'Circuit', 'flagc'],
    ['meet', 'Car meet spot', 'meet'], ['fuel', 'Fuel & charge', 'fuel'], ['landmark', 'Landmark', 'star'], ['dealer', 'Dealership row', 'car']
  ];
  const POIN = { viewpoint: ['Hawk Ridge Overlook', 'Lighthouse Bluff', 'Summit Pullout', 'Pine Ridge Lookout', 'Lake Vista'], coffee: ['Apex Coffee', 'The Pit Lane Café', 'Morning Torque', 'Harbor Roast'], museum: ['Calder Motor Museum', 'Northfield Heritage Garage'], circuit: ['Calder Raceway (sim)', 'Pine Ridge Kart Track'], meet: ['Harbor Point Lot', 'Old Mill Meet', 'Metro Rooftop'], fuel: ['Route 11 Fuel', 'Volt & Petrol', 'Lakeside Energy', 'Ridge Fuel Stop'], landmark: ['Stone Arch Bridge', 'Calder Light', 'Covered Bridge'], dealer: ['Metro Auto Row'] };
  const pois = [];
  POIT.forEach(([k, label, icon]) => {
    (POIN[k] || []).forEach((nm, i) => {
      for (let t = 0; t < 60; t++) {
        const e = edges[Math.floor(r() * edges.length)];
        if (e.dead) continue;
        if (e.type === 'local' && k !== 'coffee' && k !== 'dealer' && k !== 'meet') continue;
        if (k === 'viewpoint' && e.type !== 'scenic') continue;
        const pi = Math.floor(e.pts.length * rnd(.25, .75)); const p = e.pts[pi];
        if (pois.some(q => Math.hypot(q.x - p[0], q.y - p[1]) < 1500)) continue;
        // spur node off the road
        const p2 = e.pts[Math.min(pi + 1, e.pts.length - 1)]; const ang = Math.atan2(p2[1] - p[1], p2[0] - p[0]) + Math.PI / 2 * (r() < .5 ? 1 : -1);
        const sx = p[0] + Math.cos(ang) * 320, sy = p[1] + Math.sin(ang) * 320;
        if (inSea(sx, sy) || inLake(sx, sy)) continue;
        // split edge at pi to create junction node
        const j = splitEdge(e, pi);
        const pn = addNode(sx, sy, { poi: true });
        addEdge(j, pn, 'local', [[j.x, j.y], [sx, sy]], nm + ' access');
        pois.push({ id: 'poi' + pois.length, kind: k, label, icon, name: nm, x: sx, y: sy, node: pn.id, region: regionAt(sx, sy) });
        break;
      }
    });
  });
  function splitEdge(e, pi) {
    const p = e.pts[pi]; const j = addNode(p[0], p[1], { junction: true });
    const A = nodes[e.a], B = nodes[e.b];
    const p1 = e.pts.slice(0, pi + 1), p2 = e.pts.slice(pi);
    // replace e in place with first half; add second half
    A.e = A.e.filter(x => x !== e.id); B.e = B.e.filter(x => x !== e.id);
    e.dead = true;
    const e1 = addEdgeRaw(A, j, e, p1), e2 = addEdgeRaw(j, B, e, p2);
    if (e.coast) e1.coast = e2.coast = true;
    return j;
  }
  function addEdgeRaw(a, b, src, pts) {
    const e = { id: edges.length, a: a.id, b: b.id, type: src.type, name: src.name, pts, limit: src.limit, parent: src.parent != null ? src.parent : src.id };
    const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    e.cum = cum; e.len = cum[cum.length - 1];
    const startIdx = src.pts.indexOf(pts[0]);
    e.rad = src.rad.slice(startIdx, startIdx + pts.length);
    e.region = regionAt(pts[Math.floor(pts.length / 2)][0], pts[Math.floor(pts.length / 2)][1]);
    edges.push(e); a.e.push(e.id); b.e.push(e.id);
    return e;
  }

  // Exploration zones (circular hotspots) & sim meets
  const zones = [
    { id: 'z1', name: 'Hawk Ridge Twisties', x: 6500, y: 6000, r: 2600, kind: 'scenic' },
    { id: 'z2', name: 'Shoreline Run', x: 22500, y: 9000, r: 3000, kind: 'coast' },
    { id: 'z3', name: 'Metro Grid', x: 9000, y: 18500, r: 1300, kind: 'city' },
    { id: 'z4', name: 'Pine Hollow', x: 5000, y: 25500, r: 2800, kind: 'scenic' }
  ];

  // ---- Discovery segments ----
  const live = edges.filter(e => !e.dead);
  let segCount = 0;
  live.forEach(e => { e.seg0 = segCount; e.nseg = Math.max(1, Math.round(e.len / SEGLEN)); segCount += e.nseg; });
  const segRegion = new Uint8Array(segCount), segLen = new Float32Array(segCount);
  live.forEach(e => { for (let k = 0; k < e.nseg; k++) { const t = (k + .5) / e.nseg; const p = pointAt(e, t * e.len); segRegion[e.seg0 + k] = regionAt(p.x, p.y); segLen[e.seg0 + k] = e.len / e.nseg; } });
  const regionSegs = REGIONS.map((_, i) => { let c = 0; for (let k = 0; k < segCount; k++) if (segRegion[k] === i) c++; return c; });
  // scenic "routes" (parent edge groups) for completion
  const scenicRoutes = {}; live.filter(e => e.type === 'scenic').forEach(e => { const pid = e.parent != null ? e.parent : e.id; (scenicRoutes[pid] = scenicRoutes[pid] || { id: pid, name: e.name, edges: [], coast: !!e.coast }).edges.push(e.id); });

  function pointAt(e, s) {
    s = Math.max(0, Math.min(e.len, s));
    const c = e.cum; let lo = 0, hi = c.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; }
    const t = (s - c[lo]) / Math.max(1e-6, c[hi] - c[lo]);
    const p = e.pts[lo], q = e.pts[hi];
    return { x: p[0] + (q[0] - p[0]) * t, y: p[1] + (q[1] - p[1]) * t, ang: Math.atan2(q[1] - p[1], q[0] - p[0]), i: lo, rad: e.rad[lo] };
  }
  function segAt(e, s) { return e.seg0 + Math.min(e.nseg - 1, Math.floor(s / e.len * e.nseg)); }

  // ---- Routing (Dijkstra) ----
  function route(fromNode, toNode) {
    const N = nodes.length, dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), pe = new Int32Array(N).fill(-1), done = new Uint8Array(N);
    dist[fromNode] = 0;
    const heap = [[0, fromNode]];
    while (heap.length) {
      let bi = 0; for (let i = 1; i < heap.length; i++) if (heap[i][0] < heap[bi][0]) bi = i;
      const [d, u] = heap.splice(bi, 1)[0]; if (done[u]) continue; done[u] = 1; if (u === toNode) break;
      nodes[u].e.forEach(eid => { const e = edges[eid]; if (e.dead) return; const v = e.a === u ? e.b : e.a; const w = e.len / (e.limit || 40); const nd = d + w; if (nd < dist[v]) { dist[v] = nd; prev[v] = u; pe[v] = eid; heap.push([nd, v]); } });
    }
    if (!isFinite(dist[toNode])) return null;
    const path = []; let u = toNode; while (u !== fromNode) { path.unshift({ e: pe[u], from: prev[u], to: u }); u = prev[u]; }
    const len = path.reduce((a, p) => a + edges[p.e].len, 0);
    return { steps: path, len };
  }
  function nearestNode(x, y, filt) { let b = null, bd = 1e18; nodes.forEach(n => { if (filt && !filt(n)) return; if (!n.e.length) return; const d = (n.x - x) ** 2 + (n.y - y) ** 2; if (d < bd) { bd = d; b = n; } }); return b; }
  function nearestEdgePoint(x, y) {
    let best = null;
    live.forEach(e => { for (let i = 0; i < e.pts.length; i += 2) { const d = (e.pts[i][0] - x) ** 2 + (e.pts[i][1] - y) ** 2; if (!best || d < best.d) best = { d, e, s: e.cum[i] }; } });
    return best;
  }

  D.world = { W, H, SEGLEN, nodes, edges, live, towns, pois, zones, REGIONS, regionAt, coastX, lake, inSea, inLake, segCount, segRegion, segLen, regionSegs, scenicRoutes, pointAt, segAt, route, nearestNode, nearestEdgePoint };
})(window.D);
