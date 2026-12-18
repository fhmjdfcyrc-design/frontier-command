// Frontier Command — simulation: map, entities, pathing, combat, AI, objectives.
'use strict';
(function (FC) {
  const U = FC.UNITS, B = FC.BUILDINGS;
  const OWN = { player: 0, enemy: 1, stranded: 2 };
  let G = null;

  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  FC.dist = dist;

  function rng(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  FC.rng = rng;

  function noiseGen(rand) {
    const N = 256, p = new Float32Array(N * N);
    for (let i = 0; i < p.length; i++) p[i] = rand();
    const h = (a, b) => p[(a & 255) * N + (b & 255)];
    const s = t => t * t * (3 - 2 * t);
    const n = (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), u = s(x - xi), v = s(y - yi);
      const a = h(xi, yi) + (h(xi + 1, yi) - h(xi, yi)) * u;
      const b = h(xi, yi + 1) + (h(xi + 1, yi + 1) - h(xi, yi + 1)) * u;
      return a + (b - a) * v;
    };
    return (x, y) => n(x, y) * 0.55 + n(x * 2.1 + 31, y * 2.1 + 17) * 0.3 + n(x * 4.3 + 7, y * 4.3 + 91) * 0.15;
  }
  FC.noiseGen = noiseGen;

  function segDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1, l = dx * dx + dy * dy;
    let t = l ? ((px - x1) * dx + (py - y1) * dy) / l : 0;
    t = Math.max(0, Math.min(1, t));
    return dist(px, py, x1 + dx * t, y1 + dy * t);
  }

  // Terrain codes: 0 snow, 1 ice, 2 rock (blocked), 3 pine (blocked), 4 packed snow road
  const BLOCK_T = [0, 0, 1, 1, 0];

  function buildMap(spec, rand, autoClear) {
    const W = spec.w | 0, H = spec.h | 0, terr = new Uint8Array(W * H);
    const n = noiseGen(rand);
    const each = (cx, cy, R, fn) => {
      for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(H - 1, Math.ceil(cy + R)); y++)
        for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(W - 1, Math.ceil(cx + R)); x++) fn(x, y);
    };
    const blob = (list, code) => {
      for (const b of list || []) {
        const [cx, cy, r] = b, dens = b[3] == null ? 0.55 : b[3];
        each(cx, cy, r + 2, (x, y) => {
          const d = dist(x + 0.5, y + 0.5, cx, cy) + (n(x * 0.3 + code * 13, y * 0.3) - 0.5) * Math.min(3.5, r * 0.8);
          if (d < r) { if (code === 3) { if (rand() < dens) terr[y * W + x] = 3; } else terr[y * W + x] = code; }
        });
      }
    };
    blob(spec.ice, 1);
    blob(spec.rocks, 2);
    for (const r of spec.ridges || []) {
      const [x1, y1, x2, y2, w = 2] = r;
      const minx = Math.min(x1, x2) - w - 2, maxx = Math.max(x1, x2) + w + 2, miny = Math.min(y1, y2) - w - 2, maxy = Math.max(y1, y2) + w + 2;
      for (let y = Math.max(0, Math.floor(miny)); y <= Math.min(H - 1, maxy); y++)
        for (let x = Math.max(0, Math.floor(minx)); x <= Math.min(W - 1, maxx); x++) {
          const d = segDist(x + 0.5, y + 0.5, x1, y1, x2, y2) + (n(x * 0.4, y * 0.4 + 50) - 0.5) * 1.6;
          if (d < w / 2) terr[y * W + x] = 2;
        }
    }
    blob(spec.trees, 3);
    if (spec.border) {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const e = Math.min(x, y, W - 1 - x, H - 1 - y);
        if (e < 1 + n(x * 0.5, y * 0.5) * 2.2) terr[y * W + x] = 2;
      }
    }
    const sc = spec.scatter || {};
    for (let i = 0; i < W * H; i++) {
      if (terr[i] !== 0) continue;
      const r = rand();
      if (r < (sc.rocks || 0)) terr[i] = 2; else if (r < (sc.rocks || 0) + (sc.trees || 0)) terr[i] = 3;
    }
    for (const pp of spec.paths || []) {
      const p = Array.isArray(pp) ? pp : pp.pts, w = (Array.isArray(pp) ? 0 : pp.w) || spec.pathWidth || 4;
      for (let k = 0; k < p.length - 1; k++) {
        const a = p[k], b = p[k + 1];
        const minx = Math.min(a[0], b[0]) - w, maxx = Math.max(a[0], b[0]) + w, miny = Math.min(a[1], b[1]) - w, maxy = Math.max(a[1], b[1]) + w;
        for (let y = Math.max(0, Math.floor(miny)); y <= Math.min(H - 1, maxy); y++)
          for (let x = Math.max(0, Math.floor(minx)); x <= Math.min(W - 1, maxx); x++) {
            const d = segDist(x + 0.5, y + 0.5, a[0], a[1], b[0], b[1]) + (n(x * 0.5 + 9, y * 0.5) - 0.5) * 1.2;
            if (d < w / 2) terr[y * W + x] = 4;
          }
      }
    }
    for (const c of (spec.clear || []).concat(autoClear)) {
      const [cx, cy, r] = c;
      each(cx, cy, r, (x, y) => {
        if (dist(x + 0.5, y + 0.5, cx, cy) <= r && BLOCK_T[terr[y * W + x]]) terr[y * W + x] = 0;
      });
    }
    if (Array.isArray(spec.tiles)) {
      const code = { '.': 0, '~': 1, '#': 2, 'T': 3, '=': 4 };
      spec.tiles.forEach((row, y) => { for (let x = 0; x < row.length && x < W; x++) if (row[x] in code && y < H) terr[y * W + x] = code[row[x]]; });
    }
    return { W, H, terr };
  }

  // ---------------- entity helpers ----------------
  const cxOf = e => e.kind === 'unit' ? e.x : e.x + e.size / 2;
  const cyOf = e => e.kind === 'unit' ? e.y : e.y + e.size / 2;
  FC.cx = cxOf; FC.cy = cyOf;
  const hostile = (a, b) => (a === 0 && b === 1) || (a === 1 && b === 0);
  FC.hostile = hostile;
  const isAir = e => e.kind === 'unit' && !!e.def.air;

  function rangeTo(a, b) {
    const ax = cxOf(a), ay = cyOf(a), ar = a.kind === 'unit' ? a.def.r : 0;
    if (b.kind === 'unit') return dist(ax, ay, b.x, b.y) - ar - b.def.r;
    const nx = Math.max(b.x, Math.min(ax, b.x + b.size)), ny = Math.max(b.y, Math.min(ay, b.y + b.size));
    return dist(ax, ay, nx, ny) - ar;
  }
  FC.rangeTo = rangeTo;

  function canHit(a, t) {
    const w = a.def.weapon; if (!w) return false;
    return isAir(t) ? !!w.a : !!w.g;
  }

  function passable(x, y) {
    if (x < 0 || y < 0 || x >= G.W || y >= G.H) return false;
    const i = y * G.W + x;
    return !BLOCK_T[G.terr[i]] && G.occ[i] === 0;
  }
  FC.passable = (x, y) => passable(x, y);
  const passAt = (x, y) => passable(Math.floor(x), Math.floor(y));

  function lineClear(x0, y0, x1, y1) {
    const d = dist(x0, y0, x1, y1), steps = Math.ceil(d / 0.33);
    const nx = d ? -(y1 - y0) / d * 0.28 : 0, ny = d ? (x1 - x0) / d * 0.28 : 0;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
      if (!passAt(x, y) || !passAt(x + nx, y + ny) || !passAt(x - nx, y - ny)) return false;
    }
    return true;
  }

  // ---------------- A* ----------------
  let AS = null;
  function astarBuffers() {
    const N = G.W * G.H;
    if (!AS || AS.N !== N) AS = { N, g: new Float32Array(N), came: new Int32Array(N), seen: new Uint32Array(N), closed: new Uint32Array(N), stamp: 0, hn: new Int32Array(N * 8 + 16), hf: new Float32Array(N * 8 + 16) };
    return AS;
  }
  function nearestPassable(tx, ty, fx, fy, maxR = 10) {
    if (passable(tx, ty)) return [tx, ty];
    for (let r = 1; r <= maxR; r++) {
      let best = null, bd = 1e9;
      for (let y = ty - r; y <= ty + r; y++) for (let x = tx - r; x <= tx + r; x++) {
        if (Math.max(Math.abs(x - tx), Math.abs(y - ty)) !== r || !passable(x, y)) continue;
        const d = dist(x, y, tx, ty) * 2 + dist(x, y, fx, fy) * 0.25;
        if (d < bd) { bd = d; best = [x, y]; }
      }
      if (best) return best;
    }
    return null;
  }
  function astar(sx, sy, tx, ty) {
    const W = G.W, A = astarBuffers();
    let s0 = nearestPassable(sx, sy, tx, ty, 3); if (!s0) return null;
    const t0 = nearestPassable(tx, ty, sx, sy, 12); if (!t0) return null;
    [sx, sy] = s0; [tx, ty] = t0;
    const stamp = ++A.stamp, start = sy * W + sx, goal = ty * W + tx;
    let hs = 0; const hn = A.hn, hf = A.hf;
    const push = (node, f) => { let i = hs++; hn[i] = node; hf[i] = f; while (i > 0) { const p = (i - 1) >> 1; if (hf[p] <= hf[i]) break; [hn[p], hn[i]] = [hn[i], hn[p]]; [hf[p], hf[i]] = [hf[i], hf[p]]; i = p; } };
    const pop = () => { const top = hn[0]; hs--; hn[0] = hn[hs]; hf[0] = hf[hs]; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < hs && hf[l] < hf[m]) m = l; if (r < hs && hf[r] < hf[m]) m = r; if (m === i) break; [hn[m], hn[i]] = [hn[i], hn[m]]; [hf[m], hf[i]] = [hf[i], hf[m]]; i = m; } return top; };
    const heur = (x, y) => { const dx = Math.abs(x - tx), dy = Math.abs(y - ty); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
    A.g[start] = 0; A.seen[start] = stamp; A.came[start] = -1; push(start, heur(sx, sy));
    let best = start, bestH = heur(sx, sy), expanded = 0, found = false;
    while (hs > 0) {
      const cur = pop();
      if (A.closed[cur] === stamp) continue;
      A.closed[cur] = stamp;
      if (cur === goal) { found = true; break; }
      if (++expanded > 9000) break;
      const cx = cur % W, cy = (cur / W) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = cx + dx, ny = cy + dy;
        if (!passable(nx, ny)) continue;
        if (dx && dy && (!passable(cx + dx, cy) || !passable(cx, cy + dy))) continue;
        const ni = ny * W + nx; if (A.closed[ni] === stamp) continue;
        const ng = A.g[cur] + (dx && dy ? 1.414 : 1);
        if (A.seen[ni] !== stamp || ng < A.g[ni]) {
          A.seen[ni] = stamp; A.g[ni] = ng; A.came[ni] = cur;
          const h = heur(nx, ny); push(ni, ng + h * 1.05);
          if (h < bestH) { bestH = h; best = ni; }
        }
      }
    }
    let node = found ? goal : best; const pts = [];
    while (node !== -1 && node !== start) { pts.push([node % W + 0.5, ((node / W) | 0) + 0.5]); node = A.came[node]; }
    pts.reverse();
    return pts;
  }
  function smooth(x, y, pts) {
    const out = []; let cx = x, cy = y, i = 0;
    while (i < pts.length) {
      let j = Math.min(pts.length - 1, i + 14);
      while (j > i && !lineClear(cx, cy, pts[j][0], pts[j][1])) j--;
      out.push(pts[j]); cx = pts[j][0]; cy = pts[j][1]; i = j + 1;
    }
    return out;
  }

  // ---------------- creation ----------------
  function addEnt(e) { e.id = G.nextId++; G.ents.push(e); G.byId.set(e.id, e); return e; }

  function makeUnit(type, owner, x, y, extra) {
    const def = U[type]; if (!def) { console.warn('Unknown unit', type); return null; }
    const hpMul = owner === 1 ? G.diff.hp : 1;
    const u = addEnt(Object.assign({
      kind: 'unit', type, def, owner, x, y, hp: def.hp * hpMul, maxHp: def.hp * hpMul, face: Math.PI / 2,
      order: null, path: null, pi: 0, cool: Math.random() * 0.3, acq: Math.random() * 0.3, target: 0, carry: 0, stuck: 0, anim: Math.random() * 10
    }, extra || {}));
    return u;
  }

  function setOcc(e, val) {
    for (let y = e.y; y < e.y + e.size; y++) for (let x = e.x; x < e.x + e.size; x++)
      if (x >= 0 && y >= 0 && x < G.W && y < G.H) G.occ[y * G.W + x] = val;
  }

  function makeBuilding(type, owner, x, y, done, extra) {
    const def = B[type]; if (!def) { console.warn('Unknown building', type); return null; }
    const hpMul = owner === 1 ? G.diff.hp : 1;
    const b = addEnt(Object.assign({
      kind: 'bld', type, def, owner, x: Math.round(x), y: Math.round(y), size: def.size,
      hp: def.hp * hpMul * (done ? 1 : 0.1), maxHp: def.hp * hpMul, done: !!done, prog: done ? 1 : 0,
      queue: [], rally: null, cool: 0, acq: 0, spawnT: 5 + Math.random() * 5
    }, extra || {}));
    setOcc(b, b.id);
    if (type === 'extractor') {
      const v = G.ents.find(r => r.kind === 'res' && r.type === 'vent' && r.x === b.x && r.y === b.y && !r.dead);
      if (v) { v.ext = b.id; b.vent = v.id; }
    }
    pushUnitsOut(b);
    return b;
  }

  function makeRes(type, x, y, amount) {
    const size = type === 'vent' ? 2 : 1;
    const r = addEnt({ kind: 'res', type, owner: -1, x, y, size, amount, max: amount, ext: 0, busyUntil: 0, busyBy: 0, def: { name: type === 'vent' ? 'Flux Vent' : 'Crystal', hp: 1 }, hp: 1, maxHp: 1, var: Math.random() });
    setOcc(r, r.id);
    return r;
  }

  function pushUnitsOut(b) {
    for (const u of G.ents) {
      if (u.kind !== 'unit' || u.dead || isAir(u)) continue;
      if (u.x > b.x - 0.2 && u.x < b.x + b.size + 0.2 && u.y > b.y - 0.2 && u.y < b.y + b.size + 0.2) {
        const p = nearestPassable(Math.floor(u.x), Math.floor(u.y), cxOf(b), cyOf(b), 6);
        if (p) { u.x = p[0] + 0.5; u.y = p[1] + 0.5; u.path = null; }
      }
    }
  }

  function placeCrystalField(cx, cy, n, amount) {
    const spots = [];
    for (let r = 0; r < 6 && spots.length < n; r++) {
      const ring = [];
      for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++)
        if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) === r) ring.push([x, y]);
      ring.sort((a, b) => dist(a[0], a[1], cx, cy) - dist(b[0], b[1], cx, cy));
      for (const p of ring) {
        if (spots.length >= n) break;
        if (p[0] < 1 || p[1] < 1 || p[0] >= G.W - 1 || p[1] >= G.H - 1) continue;
        if (!passable(p[0], p[1])) continue;
        if ((p[0] + p[1]) % 2 === 0 || r <= 1) spots.push(p);
      }
    }
    for (const p of spots) makeRes('crystal', p[0], p[1], amount);
  }

  function freeSpotNear(cx, cy, fx, fy) {
    const p = nearestPassable(Math.floor(cx), Math.floor(cy), fx == null ? cx : fx, fy == null ? cy + 3 : fy, 14);
    if (!p) return [cx, cy];
    return [p[0] + 0.5 + (Math.random() - 0.5) * 0.4, p[1] + 0.5 + (Math.random() - 0.5) * 0.4];
  }

  function spawnGroup(spec, ownerName) {
    const owner = OWN[ownerName] != null ? OWN[ownerName] : ownerName;
    const out = [];
    const n = spec.n || 1;
    for (let i = 0; i < n; i++) {
      const ang = i * 2.4, rad = Math.sqrt(i) * 0.7;
      const p = freeSpotNear(spec.x + Math.cos(ang) * rad, spec.y + Math.sin(ang) * rad, spec.x, spec.y);
      const u = makeUnit(spec.type, owner, p[0], p[1], { tag: spec.tag || null });
      if (!u) continue;
      if (owner === 1 && spec.guard !== false && !spec.attack) u.home = [p[0], p[1]];
      if (spec.rescue) u.rescue = true;
      out.push(u);
    }
    return out;
  }

  // ---------------- new game ----------------
  FC.newGame = function (mission, settings) {
    const diffs = { easy: { waves: 0.6, hp: 0.85, hive: 0.7, guards: 0.7 }, normal: { waves: 1, hp: 1, hive: 1, guards: 1 }, hard: { waves: 1.4, hp: 1.15, hive: 1.3, guards: 1.25 } };
    const m = JSON.parse(JSON.stringify(mission));
    const rand = rng(((m.map && m.map.seed) || 7) * 9973 + 13);
    const p = m.player || {};
    const start = p.start || [8, 8];
    const auto = [[start[0], start[1], 7]];
    for (const r of m.resources || []) auto.push([r.x, r.y, r.type === 'vent' ? 3 : 3.5]);
    const en0 = m.enemy || {};
    for (const b of en0.bases || []) auto.push([b.x, b.y, 4 + (b.spines || b.spores ? 2 : 0)]);
    for (const st of en0.structures || []) auto.push([st.x + 1, st.y + 1, 2]);
    for (const b of p.buildings || []) auto.push([b.x + 1, b.y + 1, 3]);
    for (const g of (m.stranded || [])) auto.push([g.x, g.y, 2.5]);
    if (m.escort) auto.push([m.escort.x, m.escort.y, 2.5]);
    for (const o of m.objectives || []) if (o.type === 'reach') auto.push([o.x, o.y, (o.r || 3) + 0.5]);
    const map = buildMap(m.map, rand, auto);

    G = FC.G = {
      mission: m, settings, rand, W: map.W, H: map.H, terr: map.terr,
      occ: new Int32Array(map.W * map.H), vis: new Uint8Array(map.W * map.H),
      ents: [], byId: new Map(), nextId: 1, time: 0, res: { c: p.crystals != null ? p.crystals : 50, f: p.flux || 0 },
      up: { weapons: 0, armor: 0 }, researching: {}, fx: [], decals: [], msgs: [], pings: [],
      stats: { trained: 0, lost: 0, kills: 0, gathered: 0, built: 0 }, over: null, diff: diffs[settings.difficulty] || diffs.normal,
      tech: new Set(p.tech || FC.PLAYER_BUILD_ORDER.concat(Object.keys(U))),
      weather: Object.assign({ snow: 0.6, sight: 0, whiteout: 0 }, m.weather || {}),
      cam: { x: 0, y: 0, zoom: 1 }, tick: { vis: 0, obj: 0, ai: 0 }, alertT: 0, tagsSeen: new Set(),
      waves: [], loop: null, events: [], blds: []
    };

    for (const r of m.resources || []) {
      if (r.type === 'vent') makeRes('vent', r.x, r.y, r.amount || 2500);
      else placeCrystalField(r.x, r.y, r.n || 8, r.amount || 1500);
    }
    for (const b of p.buildings || []) makeBuilding(b.type, 0, b.x, b.y, true, { tag: b.tag || null });
    for (const g of p.units || []) spawnGroup(g, 'player').forEach(u => { u.home = null; });
    for (const g of m.stranded || []) spawnGroup(Object.assign({ rescue: true, guard: false }, g), 'stranded');
    if (m.escort) {
      const e = m.escort;
      const u = makeUnit(e.type || 'crawler', 0, e.x, e.y, { tag: e.tag || 'convoy', script: { wps: e.waypoints || [], wi: 0, startAt: e.startAt || 0, halt: e.haltRange || 6 }, noCtrl: true });
      u.face = 0;
    }
    const en = m.enemy || {};
    for (const b of en.bases || []) {
      const hiveType = b.type || 'hive';
      const sz = B[hiveType].size, hx = b.x - Math.floor(sz / 2), hy = b.y - Math.floor(sz / 2);
      const hv = makeBuilding(hiveType, 1, hx, hy, true, {
        tag: b.tag || null, spawnEvery: b.spawnEvery || (16 / (b.level || 1)), defCap: Math.round((b.defenders != null ? b.defenders : 3 + (b.level || 1) * 2) * G.diff.hive),
        spawnTypes: b.spawn || (b.level >= 3 ? { skitter: 3, spitter: 2, brute: 1, gloomwing: 1 } : b.level >= 2 ? { skitter: 3, spitter: 2, brute: 0.5 } : { skitter: 3, spitter: 1 })
      });
      const ring = (count, type, rad, off) => {
        for (let i = 0; i < count; i++) {
          const a = off + i / count * Math.PI * 2;
          const tx = Math.round(b.x + Math.cos(a) * rad - 1), ty = Math.round(b.y + Math.sin(a) * rad - 1);
          let ok = true;
          for (let y = ty; y < ty + 2; y++) for (let x = tx; x < tx + 2; x++) if (!passable(x, y)) ok = false;
          if (ok) makeBuilding(type, 1, tx, ty, true, { tag: b.tag ? b.tag + '-def' : null });
        }
      };
      ring(b.spines || 0, 'spine', sz / 2 + 2.6, 0.4);
      ring(b.spores || 0, 'spore', sz / 2 + 2.6, 1.3);
      const startDef = b.startDefenders != null ? b.startDefenders : hv.defCap;
      const types = Object.keys(hv.spawnTypes);
      for (let i = 0; i < startDef; i++) {
        const t = pickWeighted(hv.spawnTypes, rand) || types[0];
        const sp = freeSpotNear(b.x + (rand() - 0.5) * 6, b.y + (rand() - 0.5) * 6, b.x, b.y);
        const u = makeUnit(t, 1, sp[0], sp[1]); u.home = [sp[0], sp[1]]; u.homeId = hv.id;
      }
    }
    for (const st of en.structures || []) makeBuilding(st.type, 1, st.x, st.y, true, { tag: st.tag || null });
    for (const g of en.units || []) spawnGroup(Object.assign({}, g, { n: Math.max(1, Math.round((g.n || 1) * G.diff.guards)) }), 'enemy');
    G.waves = (en.waves || []).map(w => Object.assign({ fired: false }, w));
    if (en.waveLoop) G.loop = Object.assign({ k: 0, next: en.waveLoop.start || 240 }, en.waveLoop);

    G.objectives = (m.objectives || []).map(o => Object.assign({ done: false, failed: false, shown: !o.after && !o.hidden }, o));
    G.triggers = (m.triggers || []).map(t => Object.assign({ fired: false }, t));
    for (const e of G.ents) if (e.tag) G.tagsSeen.add(e.tag);

    G.blds = G.ents.filter(e => e.kind === 'bld');
    rebuildHash();
    G.cam.zoom = settings.zoom || 1;
    FC.centerCam && FC.centerCam(start[0], start[1]);
    for (const rv of m.reveal || []) reveal(rv[0], rv[1], rv[2]);
    updateVision();
    return G;
  };

  function pickWeighted(w, rand) {
    let tot = 0; for (const k in w) tot += w[k];
    let r = (rand || Math.random)() * tot;
    for (const k in w) { r -= w[k]; if (r <= 0) return k; }
    return null;
  }

  // ---------------- queries ----------------
  FC.supply = function () {
    let cap = 0, used = 0;
    for (const e of G.ents) {
      if (e.dead || e.owner !== 0) continue;
      if (e.kind === 'bld') {
        if (e.done && e.def.supplyGive) cap += e.def.supplyGive;
        for (const q of e.queue) if (q.kind === 'unit') used += U[q.type].supply;
      } else if (e.kind === 'unit') used += e.def.supply || 0;
    }
    return { used, cap: Math.min(200, cap) };
  };

  FC.hasBuilt = type => G.ents.some(e => e.kind === 'bld' && e.owner === 0 && e.type === type && e.done && !e.dead);
  FC.reqMet = req => !req || FC.hasBuilt(req);

  FC.canPlace = function (type, x, y) {
    const def = B[type];
    if (def.onVent) {
      const v = G.ents.find(r => r.kind === 'res' && r.type === 'vent' && !r.dead && r.x === x && r.y === y);
      return !!(v && !v.ext);
    }
    for (let ty = y; ty < y + def.size; ty++) for (let tx = x; tx < x + def.size; tx++) {
      if (tx < 0 || ty < 0 || tx >= G.W || ty >= G.H) return false;
      const i = ty * G.W + tx;
      if (BLOCK_T[G.terr[i]] || G.occ[i]) return false;
      if (G.vis[i] === 0) return false;
    }
    for (const u of G.ents) {
      if (u.kind !== 'unit' || u.dead || u.owner === 0 || isAir(u)) continue;
      if (u.x > x - 0.3 && u.x < x + def.size + 0.3 && u.y > y - 0.3 && u.y < y + def.size + 0.3) return false;
    }
    return true;
  };

  FC.ventAt = function (x, y) {
    for (const r of G.ents) if (r.kind === 'res' && r.type === 'vent' && !r.dead && x >= r.x - 0.5 && x < r.x + 2.5 && y >= r.y - 0.5 && y < r.y + 2.5) return r;
    return null;
  };

  // ---------------- spatial hash ----------------
  const CELL = 4; let hash = null, hashW = 0;
  function rebuildHash() {
    hashW = Math.ceil(G.W / CELL);
    const n = hashW * Math.ceil(G.H / CELL);
    if (!hash || hash.length !== n) hash = Array.from({ length: n }, () => []);
    for (const c of hash) c.length = 0;
    for (const e of G.ents) {
      if (e.dead || e.kind !== 'unit') continue;
      const ci = Math.min(hash.length - 1, Math.max(0, (Math.floor(e.y / CELL)) * hashW + Math.floor(e.x / CELL)));
      hash[ci].push(e);
    }
  }
  function unitsNear(x, y, r, fn) {
    const x0 = Math.max(0, Math.floor((x - r) / CELL)), x1 = Math.min(hashW - 1, Math.floor((x + r) / CELL));
    const y0 = Math.max(0, Math.floor((y - r) / CELL)), y1 = Math.min(Math.ceil(G.H / CELL) - 1, Math.floor((y + r) / CELL));
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) for (const e of hash[cy * hashW + cx]) fn(e);
  }
  FC.unitsNear = unitsNear;

  function findTarget(u, radius) {
    let best = null, bs = 1e9;
    const x = cxOf(u), y = cyOf(u);
    unitsNear(x, y, radius + 1, e => {
      if (e.dead || !hostile(u.owner, e.owner) || !canHit(u, e)) return;
      if (u.owner === 0 && !visibleTo0(e)) return;
      const d = rangeTo(u, e); if (d > radius) return;
      const s = d + (e.def.weapon || e.def.heal ? 0 : 2.5) + (e.script ? -1 : 0);
      if (s < bs) { bs = s; best = e; }
    });
    for (const e of G.blds) {
      if (e.dead || !hostile(u.owner, e.owner) || !canHit(u, e)) continue;
      const d = rangeTo(u, e); if (d > radius) continue;
      const s = d + (e.def.weapon ? 1.5 : 5);
      if (s < bs) { bs = s; best = e; }
    }
    return best;
  }

  function visibleTo0(e) {
    if (e.owner === 0) return true;
    const x = Math.floor(cxOf(e)), y = Math.floor(cyOf(e));
    if (e.kind === 'bld') {
      for (let ty = e.y; ty < e.y + e.size; ty++) for (let tx = e.x; tx < e.x + e.size; tx++) if (G.vis[ty * G.W + tx] === 2) return true;
      return false;
    }
    return G.vis[y * G.W + x] === 2;
  }
  FC.visible = e => visibleTo0(e);

  // ---------------- movement ----------------
  function computePath(u, gx, gy) {
    u.pgx = gx; u.pgy = gy; u.pi = 0; u.repath = 0.5 + Math.random() * 0.3;
    if (lineClear(u.x, u.y, gx, gy)) { u.path = [[gx, gy]]; return; }
    const pts = astar(Math.floor(u.x), Math.floor(u.y), Math.floor(gx), Math.floor(gy));
    if (!pts || !pts.length) { u.path = [[gx, gy]]; return; }
    const lastTile = pts[pts.length - 1];
    if (passAt(gx, gy) && Math.floor(gx) === Math.floor(lastTile[0]) && Math.floor(gy) === Math.floor(lastTile[1])) pts[pts.length - 1] = [gx, gy];
    u.path = smooth(u.x, u.y, pts);
  }

  function step(u, tx, ty, dt) {
    const dx = tx - u.x, dy = ty - u.y, d = Math.hypot(dx, dy);
    if (d < 1e-4) return 0;
    const s = Math.min(d, u.def.speed * dt);
    const nx = u.x + dx / d * s, ny = u.y + dy / d * s;
    u.face = Math.atan2(dy, dx); u.moving = true;
    if (isAir(u)) { u.x = Math.max(0.2, Math.min(G.W - 0.2, nx)); u.y = Math.max(0.2, Math.min(G.H - 0.2, ny)); return s; }
    if (passAt(nx, ny)) { u.x = nx; u.y = ny; return s; }
    if (passAt(nx, u.y)) { u.x = nx; return s * 0.7; }
    if (passAt(u.x, ny)) { u.y = ny; return s * 0.7; }
    return 0;
  }

  // returns true when arrived
  function moveTo(u, gx, gy, dt, near) {
    const dd = dist(u.x, u.y, gx, gy);
    if (dd <= (near || 0.2)) { u.path = null; u.stuck = 0; return true; }
    if (isAir(u)) { step(u, gx, gy, dt); return false; }
    u.repath = (u.repath || 0) - dt;
    if (!u.path || dist(u.pgx, u.pgy, gx, gy) > 0.9 || (u.repath <= 0 && u.stuck > 0.4)) computePath(u, gx, gy);
    let wp = u.path[u.pi];
    if (!wp) { u.path = null; return dd < 1.6; }
    if (dist(u.x, u.y, wp[0], wp[1]) < 0.18) {
      if (u.pi < u.path.length - 1) { u.pi++; wp = u.path[u.pi]; }
      else { u.path = null; return dd < 1.6 || dd <= (near || 0.2) + 0.2; }
    }
    const moved = step(u, wp[0], wp[1], dt);
    const expect = u.def.speed * dt;
    if (moved < expect * 0.35 || (u.lastX != null && dist(u.x, u.y, u.lastX, u.lastY) < expect * 0.3)) u.stuck += dt; else u.stuck = Math.max(0, u.stuck - dt * 2);
    u.lastX = u.x; u.lastY = u.y;
    if (u.stuck > 0.7 && dd < 2.6) { u.stuck = 0; u.path = null; return true; }
    if (u.stuck > 1.4) { u.stuck = 0; u.path = null; }
    return false;
  }

  // ---------------- combat ----------------
  function fire(a, t) {
    const w = a.def.weapon; a.cool = w.cd * (0.95 + Math.random() * 0.1);
    let dmg = w.dmg + (a.owner === 0 ? G.up.weapons * (w.up || 1) : 0);
    const tx = cxOf(t), ty = cyOf(t);
    damage(t, dmg, a);
    if (w.splash) {
      const hit = e => { if (e !== t && !e.dead && hostile(a.owner, e.owner) && isAir(e) === isAir(t) && dist(e.x, e.y, tx, ty) < w.splash + e.def.r) damage(e, dmg * 0.5, a); };
      unitsNear(tx, ty, w.splash + 1, hit);
    }
    a.face = Math.atan2(ty - cyOf(a), tx - cxOf(a));
    G.fx.push({ t: w.fx || 'bullet', x0: cxOf(a), y0: cyOf(a) - (isAir(a) ? 0.6 : 0), x1: tx + (Math.random() - 0.5) * 0.3, y1: ty - (isAir(t) ? 0.6 : 0) + (Math.random() - 0.5) * 0.3, life: 0, max: w.fx === 'shell' || w.fx === 'grenade' || w.fx === 'acid' || w.fx === 'spine' ? 0.32 : 0.12, owner: a.owner, splash: w.splash || 0 });
    FC.sfx && FC.sfx(w.fx || 'bullet', tx, ty);
  }

  function damage(t, dmg, src) {
    if (t.dead || t.kind === 'res') return;
    const armor = (t.def.armor || 0) + (t.owner === 0 ? G.up.armor : 0);
    t.hp -= Math.max(0.5, dmg - armor);
    t.hitT = 0.12;
    if (t.owner === 0 && src && G.alertT <= 0 && !visibleOnScreen(t)) {
      G.alertT = 12; FC.alert && FC.alert(t.kind === 'bld' ? 'Base under attack' : 'Units under attack', cxOf(t), cyOf(t));
    }
    if (t.hp <= 0) { kill(t, src); return; }
    if (src && !src.dead && t.kind === 'unit') {
      // retaliation
      if (t.def.weapon && canHit(t, src) && (!t.order || (t.order.t === 'move' && t.owner === 1 && !t.order.flee)) && !t.script) {
        t.order = { t: 'amove', x: t.x, y: t.y, auto: true, ox: t.x, oy: t.y }; t.target = src.id;
      }
      if (t.owner === 1) {
        unitsNear(t.x, t.y, 6, o => {
          if (o.owner === 1 && !o.dead && !o.order && o.def.weapon && canHit(o, src)) { o.order = { t: 'amove', x: o.x, y: o.y, auto: true, ox: o.x, oy: o.y }; o.target = src.id; }
        });
      } else if (t.def.worker && t.order && t.order.t === 'gather') {
        unitsNear(t.x, t.y, 7, o => {
          if (o.owner === 0 && !o.dead && !o.order && o.def.weapon && !o.def.worker && canHit(o, src)) { o.order = { t: 'amove', x: o.x, y: o.y, auto: true, ox: o.x, oy: o.y }; o.target = src.id; }
        });
      }
    }
  }
  FC.damage = damage;

  function visibleOnScreen(e) { return FC.onScreen ? FC.onScreen(cxOf(e), cyOf(e)) : false; }

  function kill(t, src) {
    if (t.dead) return;
    t.dead = true; t.hp = 0;
    if (t.kind === 'res') { setOcc(t, 0); return; }
    const x = cxOf(t), y = cyOf(t);
    if (t.kind === 'bld') {
      setOcc(t, 0);
      if (t.vent) { const v = G.byId.get(t.vent); if (v && !v.dead) { v.ext = 0; setOcc(v, v.id); } }
      if (t.owner === 0 && !t.done) { /* refund nothing */ }
      G.decals.push({ x, y, r: t.size * 0.7, t: 'scorch', owner: t.owner });
      for (let i = 0; i < 6 + t.size * 3; i++) G.fx.push({ t: 'boom', x0: x + (Math.random() - 0.5) * t.size, y0: y + (Math.random() - 0.5) * t.size, life: -Math.random() * 0.6, max: 0.6, r: 0.6 + Math.random() * 0.8, owner: t.owner });
      FC.sfx && FC.sfx('bigboom', x, y);
    } else {
      G.decals.push({ x, y, r: t.def.r * 1.4, t: t.def.bio ? (t.owner === 1 ? 'ichor' : 'blood') : 'scorch', owner: t.owner, air: isAir(t) });
      G.fx.push({ t: t.def.bio ? 'splat' : 'boom', x0: x, y0: y, life: 0, max: 0.5, r: t.def.r * 2, owner: t.owner });
      FC.sfx && FC.sfx(t.def.bio ? 'splat' : 'boom', x, y);
    }
    if (t.owner === 0) G.stats.lost++;
    if (t.owner === 1 && src && src.owner === 0) G.stats.kills++;
    if (t.kind === 'bld' && t.owner === 0) for (const q of t.queue) { if (q.cost) { G.res.c += q.cost[0]; G.res.f += q.cost[1]; } }
    if (FC.onDeath) FC.onDeath(t);
  }

  // ---------------- orders ----------------
  FC.issue = function (units, order, queue) {
    const list = units.filter(u => u && !u.dead && u.owner === 0 && u.kind === 'unit' && !u.noCtrl);
    if (!list.length) return;
    // formation offsets for move-type orders
    let cx = 0, cy = 0; for (const u of list) { cx += u.x; cy += u.y; } cx /= list.length; cy /= list.length;
    const spread = Math.max(...list.map(u => dist(u.x, u.y, cx, cy)));
    const keepFormation = (order.t === 'move' || order.t === 'amove') && list.length > 1;
    list.forEach((u, i) => {
      let o = Object.assign({}, order);
      if (keepFormation) {
        const tight = spread < 4 && dist(cx, cy, order.x, order.y) > 3;
        let ox, oy;
        if (tight) { ox = u.x - cx; oy = u.y - cy; }
        else { const a = i * 2.39996, r = Math.sqrt(i) * 0.75; ox = Math.cos(a) * r; oy = Math.sin(a) * r; }
        const tx = order.x + ox, ty = order.y + oy;
        if (isAir(u) || passAt(tx, ty)) { o.x = tx; o.y = ty; }
      }
      if (u.def.worker && u.carry > 0 && o.t === 'gather' && (!u.order || u.order.t !== 'gather')) o.phase = 'return';
      if (o.t === 'attack' && !u.def.weapon && !u.def.heal) o = { t: 'move', x: order.tx, y: order.ty };
      if (o.t === 'gather' && !u.def.worker) o = { t: 'move', x: order.tx, y: order.ty };
      if (o.t === 'build' && i > 0) return;
      if (o.t === 'construct' && !u.def.worker) o = { t: 'move', x: order.tx, y: order.ty };
      if (u.order && u.order.t === 'build' && u.order.paid && o.t !== 'build') refundBuild(u.order);
      if (queue && u.order && (o.t === 'move' || o.t === 'amove')) {
        let last = u.order; let guard = 0; while (last.next && guard++ < 10) last = last.next;
        last.next = o;
      } else {
        u.order = o; u.target = 0;
      }
      u.path = null; u.stuck = 0;
      if (o.t !== 'gather' && o.t !== 'construct') u.mining = 0;
    });
  };

  function refundBuild(o) { const c = B[o.type].cost; G.res.c += c[0]; G.res.f += c[1]; o.paid = false; }

  FC.orderBuild = function (worker, type, x, y) {
    const def = B[type]; const c = def.cost;
    if (G.res.c < c[0] || G.res.f < c[1]) return 'Not enough resources';
    if (!FC.canPlace(type, x, y)) return 'Cannot build there';
    G.res.c -= c[0]; G.res.f -= c[1];
    if (worker.order && worker.order.t === 'build' && worker.order.paid) refundBuild(worker.order);
    worker.order = { t: 'build', type, x, y, paid: true }; worker.path = null;
    return null;
  };

  FC.train = function (b, type) {
    const def = U[type];
    if (b.queue.length >= 5) return 'Queue is full';
    if (!FC.reqMet(def.req)) return 'Requires ' + B[def.req].name;
    if (G.res.c < def.cost[0]) return 'Not enough crystals';
    if (G.res.f < def.cost[1]) return 'Not enough flux';
    const s = FC.supply();
    if (s.used + def.supply > s.cap) return 'Build more Habitats (supply)';
    G.res.c -= def.cost[0]; G.res.f -= def.cost[1];
    b.queue.push({ kind: 'unit', type, t: 0, time: def.time, cost: def.cost.slice() });
    return null;
  };

  FC.research = function (b, key) {
    const R = FC.RESEARCH[key], lvl = G.up[key] + (G.researching[key] ? 1 : 0);
    if (lvl >= R.max) return 'Fully researched';
    if (G.researching[key]) return 'Already researching';
    if (b.queue.length) return 'Busy';
    const [c, f, time] = R.levels[lvl];
    if (G.res.c < c) return 'Not enough crystals';
    if (G.res.f < f) return 'Not enough flux';
    G.res.c -= c; G.res.f -= f; G.researching[key] = true;
    b.queue.push({ kind: 'research', type: key, t: 0, time, cost: [c, f] });
    return null;
  };

  FC.cancelQueue = function (b, idx) {
    const q = b.queue[idx == null ? b.queue.length - 1 : idx]; if (!q) return;
    if (q.cost) { G.res.c += q.cost[0]; G.res.f += q.cost[1]; }
    if (q.kind === 'research') G.researching[q.type] = false;
    b.queue.splice(b.queue.indexOf(q), 1);
  };

  FC.cancelConstruction = function (b) {
    if (b.done || b.owner !== 0) return;
    G.res.c += Math.floor(b.def.cost[0] * 0.75); G.res.f += Math.floor(b.def.cost[1] * 0.75);
    kill(b, null); G.stats.lost--;
  };

  // ---------------- unit update ----------------
  function unitUpdate(u, dt) {
    if (u.cool > 0) u.cool -= dt;
    u.moving = false; u.anim += dt;
    if (u.hitT > 0) u.hitT -= dt;
    if (u.script) { scriptUpdate(u, dt); return; }
    if (u.owner === 2) return;
    if (u.def.heal) medicUpdate(u, dt);
    const o = u.order;
    if (!o) { idleUpdate(u, dt); return; }
    switch (o.t) {
      case 'move':
        if (moveTo(u, o.x, o.y, dt, o.near || 0.2)) u.order = o.next || null;
        break;
      case 'amove': amoveUpdate(u, o, dt); break;
      case 'attack': attackUpdate(u, o, dt); break;
      case 'hold': holdUpdate(u, dt); break;
      case 'gather': gatherUpdate(u, o, dt); break;
      case 'build': buildUpdate(u, o, dt); break;
      case 'construct': constructUpdate(u, o, dt); break;
      default: u.order = null;
    }
  }

  function engage(u, t, dt) {
    const w = u.def.weapon;
    if (!w) return false;
    const r = rangeTo(u, t);
    if (r <= w.range) {
      u.path = null; u.face = Math.atan2(cyOf(t) - u.y, cxOf(t) - u.x);
      if (u.cool <= 0) fire(u, t);
      return true;
    }
    moveTo(u, cxOf(t), cyOf(t), dt, 0);
    return true;
  }

  function idleUpdate(u, dt) {
    if (u.owner === 1 && u.wave) { u.acq -= dt; if (u.acq <= 0) { u.acq = 1; waveRetarget(u); } return; }
    if (u.owner === 1 && u.home && dist(u.x, u.y, u.home[0], u.home[1]) > 1.5) { u.order = { t: 'move', x: u.home[0], y: u.home[1] }; return; }
    if (!u.def.weapon) return;
    u.acq -= dt; if (u.acq > 0) return;
    u.acq = 0.3 + Math.random() * 0.15;
    const t = findTarget(u, u.owner === 0 ? Math.max(u.def.weapon.range + 1, u.def.sight - 1 - G.weather.sight) : u.def.sight);
    if (t) { u.order = { t: 'amove', x: u.x, y: u.y, auto: true, ox: u.x, oy: u.y }; u.target = t.id; }
  }

  function amoveUpdate(u, o, dt) {
    if (u.def.weapon) {
      let t = u.target ? G.byId.get(u.target) : null;
      const leash = o.auto ? (u.owner === 1 && u.home ? 11 : 8) : 1e9;
      if (t && (t.dead || !canHit(u, t) || rangeTo(u, t) > u.def.sight + 3 || (u.owner === 0 && !visibleTo0(t)))) { t = null; u.target = 0; }
      if (t && o.auto && dist(u.x, u.y, o.ox, o.oy) > leash && rangeTo(u, t) > u.def.weapon.range) { t = null; u.target = 0; u.order = { t: 'move', x: o.ox, y: o.oy, flee: true }; return; }
      u.acq -= dt;
      if (u.acq <= 0) {
        u.acq = 0.3 + Math.random() * 0.1;
        // re-evaluate: prefer something already in range
        const nt = findTarget(u, t ? u.def.weapon.range + 0.5 : u.def.sight - (u.owner === 0 ? G.weather.sight : 0));
        if (nt && (!t || rangeTo(u, t) > u.def.weapon.range)) { t = nt; u.target = nt.id; }
      }
      if (t) { engage(u, t, dt); return; }
    }
    if (o.auto) { if (moveTo(u, o.ox, o.oy, dt, 0.5)) u.order = null; return; }
    if (moveTo(u, o.x, o.y, dt, 0.5)) u.order = o.next || null;
  }

  function attackUpdate(u, o, dt) {
    const t = G.byId.get(o.id);
    if (!t || t.dead) { u.order = o.next || null; return; }
    if (u.owner === 0 && t.owner === 1 && !visibleTo0(t) && rangeTo(u, t) > 1) { u.order = { t: 'move', x: cxOf(t), y: cyOf(t) }; return; }
    if (!u.def.weapon || !canHit(u, t)) { if (moveTo(u, cxOf(t), cyOf(t), dt, 1)) u.order = null; return; }
    engage(u, t, dt);
  }

  function holdUpdate(u, dt) {
    if (!u.def.weapon) return;
    let t = u.target ? G.byId.get(u.target) : null;
    if (t && (t.dead || rangeTo(u, t) > u.def.weapon.range)) { t = null; u.target = 0; }
    u.acq -= dt;
    if (!t && u.acq <= 0) { u.acq = 0.25; t = findTarget(u, u.def.weapon.range); if (t) u.target = t.id; }
    if (t) { u.face = Math.atan2(cyOf(t) - u.y, cxOf(t) - u.x); if (u.cool <= 0) fire(u, t); }
  }

  function medicUpdate(u, dt) {
    const R = u.def.heal;
    let t = u.healT ? G.byId.get(u.healT) : null;
    if (t && (t.dead || t.hp >= t.maxHp || dist(u.x, u.y, t.x, t.y) > (u.order ? R.range + 0.5 : 8))) { t = null; u.healT = 0; }
    if (!t) {
      let bd = 1e9;
      unitsNear(u.x, u.y, u.order ? R.range + 0.5 : 7, e => {
        if (e.dead || e.owner !== u.owner || !e.def.bio || e.hp >= e.maxHp || e === u) return;
        const d = dist(u.x, u.y, e.x, e.y); if (d < bd) { bd = d; t = e; }
      });
      if (t) u.healT = t.id;
    }
    if (!t) return;
    const d = dist(u.x, u.y, t.x, t.y) - u.def.r - t.def.r;
    if (d <= R.range) {
      t.hp = Math.min(t.maxHp, t.hp + R.rate * dt); u.healing = 0.2;
      if (Math.random() < dt * 6) G.fx.push({ t: 'heal', x0: t.x + (Math.random() - 0.5) * 0.4, y0: t.y, life: 0, max: 0.6, owner: 0 });
    } else if (!u.order) moveTo(u, t.x, t.y, dt, R.range * 0.7);
  }

  function nearestDropoff(u) {
    let best = null, bd = 1e9;
    for (const b of G.blds) if (!b.dead && b.owner === u.owner && b.done && b.def.dropoff) { const d = rangeTo(u, b); if (d < bd) { bd = d; best = b; } }
    return best;
  }

  function gatherUpdate(u, o, dt) {
    let src = G.byId.get(o.id);
    const isFlux = src && src.kind === 'bld';
    if (!src || src.dead || (src.kind === 'res' && src.amount <= 0) || (isFlux && (!src.done || src.owner !== u.owner))) {
      // find another crystal nearby
      if (!isFlux && src) {
        const alt = nearbyCrystal(cxOf(src), cyOf(src), u, 9);
        if (alt) { o.id = alt.id; return; }
      }
      if (u.carry > 0) o.phase = 'return'; else { u.order = null; return; }
    }
    if (o.phase === 'return') {
      const d = nearestDropoff(u);
      if (!d) { u.order = null; return; }
      if (rangeTo(u, d) <= 0.35) {
        if (u.carryType === 'f') G.res.f += u.carry; else G.res.c += u.carry;
        G.stats.gathered += u.carry; u.carry = 0; o.phase = 'go';
        if (!src || src.dead) u.order = null;
      } else moveTo(u, cxOf(d), cyOf(d), dt, 0);
      return;
    }
    if (o.phase === 'mine') {
      u.mining -= dt;
      if (u.mining <= 0) {
        if (isFlux) {
          const v = G.byId.get(src.vent); const take = Math.min(4, v ? v.amount : 0) || 1;
          if (v) { v.amount = Math.max(0, v.amount - take); }
          u.carry = take; u.carryType = 'f';
        } else {
          const take = Math.min(5, src.amount); src.amount -= take; u.carry = take; u.carryType = 'c';
          if (src.amount <= 0) kill(src, null);
        }
        o.phase = 'return';
      }
      return;
    }
    // go
    if (u.carry > 0 && u.carryType !== (isFlux ? 'f' : 'c')) { o.phase = 'return'; return; }
    if (rangeTo(u, src) <= 0.3) {
      if (src.busyUntil > G.time && src.busyBy !== u.id) {
        if (!isFlux) { const alt = nearbyCrystal(cxOf(src), cyOf(src), u, 4, true); if (alt) { o.id = alt.id; return; } }
        u.waitT = (u.waitT || 0) + dt; return;
      }
      const mt = isFlux ? 1.4 : 2.2;
      src.busyUntil = G.time + mt + 0.15; src.busyBy = u.id;
      u.mining = mt; o.phase = 'mine'; u.face = Math.atan2(cyOf(src) - u.y, cxOf(src) - u.x);
    } else moveTo(u, cxOf(src), cyOf(src), dt, 0);
  }

  function nearbyCrystal(x, y, u, r, freeOnly) {
    let best = null, bd = 1e9;
    for (const e of G.ents) {
      if (e.kind !== 'res' || e.type !== 'crystal' || e.dead || e.amount <= 0) continue;
      const d = dist(cxOf(e), cyOf(e), x, y); if (d > r) continue;
      if (freeOnly && e.busyUntil > G.time) continue;
      const s = d + rangeTo(u, e) * 0.5 + (e.busyUntil > G.time ? 3 : 0);
      if (s < bd) { bd = s; best = e; }
    }
    return best;
  }

  function buildUpdate(u, o, dt) {
    const def = B[o.type];
    const rect = { kind: 'bld', x: o.x, y: o.y, size: def.size };
    if (rangeTo(u, rect) <= 0.9) {
      if (!FC.canPlace(o.type, o.x, o.y)) {
        if (o.paid) refundBuild(o);
        u.order = null; FC.toast && FC.toast('Cannot build there — something is in the way');
        return;
      }
      o.paid = false;
      const b = makeBuilding(o.type, u.owner, o.x, o.y, false);
      G.stats.built++;
      u.order = { t: 'construct', id: b.id };
      FC.sfx && FC.sfx('place');
    } else moveTo(u, o.x + def.size / 2, o.y + def.size / 2, dt, 0);
  }

  function constructUpdate(u, o, dt) {
    const b = G.byId.get(o.id);
    if (!b || b.dead || b.done) {
      u.order = null;
      if (b && !b.dead && b.type === 'extractor') u.order = { t: 'gather', id: b.id, phase: 'go' };
      return;
    }
    if (rangeTo(u, b) > 0.9) { moveTo(u, cxOf(b), cyOf(b), dt, 0); return; }
    u.face = Math.atan2(cyOf(b) - u.y, cxOf(b) - u.x); u.building = 0.2;
    const inc = dt / (b.def.time * (G.settings.fastBuild ? 0.5 : 1));
    b.prog = Math.min(1, b.prog + inc); b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.9 * inc);
    if (Math.random() < dt * 5) G.fx.push({ t: 'spark', x0: u.x + Math.cos(u.face) * 0.4, y0: u.y + Math.sin(u.face) * 0.4, life: 0, max: 0.3, owner: 0 });
    if (b.prog >= 1) {
      b.done = true;
      FC.toast && FC.toast(b.def.name + ' complete', 'good');
      FC.sfx && FC.sfx('done');
      u.order = b.type === 'extractor' ? { t: 'gather', id: b.id, phase: 'go' } : null;
      if (FC.onBuilt) FC.onBuilt(b);
    }
  }

  function scriptUpdate(u, dt) {
    const s = u.script;
    if (G.time < s.startAt || s.done) return;
    let threat = false;
    unitsNear(u.x, u.y, s.halt, e => { if (!e.dead && e.owner === 1 && dist(e.x, e.y, u.x, u.y) < s.halt) threat = true; });
    if (!threat) for (const b of G.blds) if (!b.dead && b.owner === 1 && b.def.weapon && b.def.weapon.g && rangeTo(u, b) < b.def.weapon.range + 1.5) threat = true;
    u.halted = threat;
    if (threat) return;
    const wp = s.wps[s.wi];
    if (!wp) { s.done = true; return; }
    if (moveTo(u, wp[0], wp[1], dt, 0.6)) s.wi++;
  }

  // ---------------- buildings ----------------
  function bldUpdate(b, dt) {
    if (b.hitT > 0) b.hitT -= dt;
    if (!b.done) return;
    const w = b.def.weapon;
    if (w) {
      if (b.cool > 0) b.cool -= dt;
      let t = b.target ? G.byId.get(b.target) : null;
      if (t && (t.dead || rangeTo(b, t) > w.range || (b.owner === 0 && !visibleTo0(t)))) { t = null; b.target = 0; }
      b.acq -= dt;
      if (!t && b.acq <= 0) { b.acq = 0.3; t = findTarget(b, w.range); if (t) b.target = t.id; }
      if (t && b.cool <= 0) fire(b, t);
      if (t) b.face = Math.atan2(cyOf(t) - cyOf(b), cxOf(t) - cxOf(b));
    }
    if (b.queue.length) {
      const q = b.queue[0];
      if (q.kind === 'unit' && q.t === 0) {
        const s = FC.supply(); // supply already reserved at queue time
        if (s.used > s.cap + 0.01 && !q.warned) { q.warned = true; }
      }
      q.t += dt * (G.settings.fastBuild ? 2 : 1);
      if (q.t >= q.time) {
        b.queue.shift();
        if (q.kind === 'unit') {
          const fx = b.rally ? b.rally[0] : cxOf(b), fy = b.rally ? b.rally[1] : b.y + b.size + 1;
          let sx = Math.max(b.x - 0.5, Math.min(b.x + b.size + 0.5, fx)), sy = Math.max(b.y - 0.5, Math.min(b.y + b.size + 0.5, fy));
          const p = freeSpotNear(sx, sy, fx, fy);
          const u = makeUnit(q.type, b.owner, p[0], p[1]);
          G.stats.trained++;
          if (b.rally) {
            const r = b.rally;
            if (r[2] && u.def.worker) u.order = { t: 'gather', id: r[2], phase: 'go' };
            else u.order = { t: 'move', x: r[0] + (Math.random() - 0.5), y: r[1] + (Math.random() - 0.5) };
          }
          if (FC.onTrained) FC.onTrained(u);
        } else if (q.kind === 'research') {
          G.up[q.type]++; G.researching[q.type] = false;
          FC.toast && FC.toast(FC.RESEARCH[q.type].name + ' level ' + G.up[q.type] + ' complete', 'good');
          FC.sfx && FC.sfx('done');
        }
      }
    }
    if (b.owner === 1 && b.def.spawner) hiveUpdate(b, dt);
  }

  function hiveUpdate(b, dt) {
    b.spawnT -= dt;
    if (b.spawnT > 0) return;
    b.spawnT = b.spawnEvery;
    let n = 0; for (const e of G.ents) if (!e.dead && e.homeId === b.id) n++;
    if (n >= b.defCap) return;
    const t = pickWeighted(b.spawnTypes);
    const ang = Math.random() * Math.PI * 2, rad = b.size / 2 + 1.5 + Math.random() * 3;
    const p = freeSpotNear(cxOf(b) + Math.cos(ang) * rad, cyOf(b) + Math.sin(ang) * rad, cxOf(b), cyOf(b));
    const u = makeUnit(t, 1, p[0], p[1]); u.home = [p[0], p[1]]; u.homeId = b.id;
    G.fx.push({ t: 'splat', x0: p[0], y0: p[1], life: 0, max: 0.5, r: 0.6, owner: 1 });
  }

  // ---------------- AI waves ----------------
  function playerTargetFrom(x, y) {
    let best = null, bd = 1e9;
    for (const b of G.blds) if (!b.dead && b.owner === 0) { const d = dist(cxOf(b), cyOf(b), x, y); if (d < bd) { bd = d; best = b; } }
    if (best) return [cxOf(best), cyOf(best) + best.size / 2 + 0.6];
    for (const u of G.ents) if (u.kind === 'unit' && !u.dead && u.owner === 0) { const d = dist(u.x, u.y, x, y); if (d < bd) { bd = d; best = u; } }
    return best ? [best.x, best.y] : null;
  }
  function waveRetarget(u) {
    const t = playerTargetFrom(u.x, u.y);
    if (t) { u.order = { t: 'amove', x: t[0], y: t[1] }; u.path = null; }
  }

  function resolveSource(src) {
    if (Array.isArray(src)) return src;
    if (typeof src === 'string') {
      const b = G.ents.find(e => e.tag === src && !e.dead && e.kind === 'bld');
      if (!b) return null;
      return [cxOf(b), cyOf(b) + b.size / 2 + 1];
    }
    return null;
  }

  function fireWave(units, from, target) {
    const sources = (Array.isArray(from) && Array.isArray(from[0])) || (Array.isArray(from) && typeof from[0] === 'string') ? from : [from];
    const live = sources.map(resolveSource).filter(Boolean);
    if (!live.length) return 0;
    let spawned = 0;
    live.forEach((src, si) => {
      for (const type in units) {
        let n = units[type] * G.diff.waves / live.length;
        n = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
        for (let i = 0; i < n; i++) {
          const p = freeSpotNear(src[0] + (Math.random() - 0.5) * 3, src[1] + (Math.random() - 0.5) * 3, src[0], src[1]);
          const u = makeUnit(type, 1, p[0], p[1]); u.wave = true; spawned++;
          const tg = target ? target : playerTargetFrom(p[0], p[1]);
          if (tg) u.order = { t: 'amove', x: tg[0], y: tg[1] };
        }
      }
    });
    return spawned;
  }
  FC.fireWave = fireWave;

  function aiUpdate() {
    for (const w of G.waves) {
      if (!w.fired && G.time >= w.at) {
        w.fired = true;
        const n = fireWave(w.units, w.from || [[G.W / 2, 1]], w.target);
        if (n && w.msg) FC.say && FC.say(w.msg, w.who);
      }
    }
    const L = G.loop;
    if (L && G.time >= L.next && (!L.until || G.time < L.until)) {
      const k = L.k++;
      const units = {};
      for (const type in L.base) units[type] = L.base[type] + (L.grow && L.grow[type] ? L.grow[type] * k : 0);
      for (const type in L.grow || {}) if (!(type in units)) units[type] = L.grow[type] * k;
      for (const type in L.unlock || {}) if (k < L.unlock[type]) delete units[type];
      fireWave(units, L.from || [[G.W / 2, 1]]);
      L.next += Math.max(L.min || 35, (L.every || 90) - k * (L.speedup || 0));
    }
  }

  // ---------------- vision ----------------
  const circles = {};
  function circleOffsets(r) {
    const k = Math.round(r * 2) / 2;
    if (circles[k]) return circles[k];
    const out = []; const R = Math.ceil(k);
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) if (x * x + y * y <= k * k + 0.5) out.push(x, y);
    return (circles[k] = out);
  }
  function updateVision() {
    const vis = G.vis, W = G.W, H = G.H;
    for (let i = 0; i < vis.length; i++) if (vis[i] === 2) vis[i] = 1;
    for (const e of G.ents) {
      if (e.dead || e.owner !== 0) continue;
      const sight = Math.max(3, (e.def.sight || 6) - (e.kind === 'unit' ? G.weather.sight : 0) * (isAir(e) ? 0.5 : 1));
      const offs = circleOffsets(e.kind === 'bld' && !e.done ? 4 : sight);
      const cx = Math.floor(cxOf(e)), cy = Math.floor(cyOf(e));
      for (let i = 0; i < offs.length; i += 2) {
        const x = cx + offs[i], y = cy + offs[i + 1];
        if (x >= 0 && y >= 0 && x < W && y < H) vis[y * W + x] = 2;
      }
    }
    for (const e of G.blds) if (e.owner === 1 && !e.dead && visibleTo0(e)) e.seen = true;
    if (FC.onVision) FC.onVision();
  }
  function reveal(x, y, r) {
    const offs = circleOffsets(r);
    for (let i = 0; i < offs.length; i += 2) {
      const tx = Math.floor(x) + offs[i], ty = Math.floor(y) + offs[i + 1];
      if (tx >= 0 && ty >= 0 && tx < G.W && ty < G.H && G.vis[ty * G.W + tx] === 0) G.vis[ty * G.W + tx] = 1;
    }
  }
  FC.reveal = reveal;

  // ---------------- objectives & triggers ----------------
  function countPlayer(kind, type) {
    let n = 0;
    for (const e of G.ents) if (!e.dead && e.owner === 0 && e.kind === kind && (type === 'army' ? !e.def.worker && !e.noCtrl : e.type === type) && (kind !== 'bld' || e.done)) n++;
    return n;
  }
  function tagAlive(tag) { return G.ents.some(e => !e.dead && e.tag === tag); }

  function objState(o) {
    switch (o.type) {
      case 'build': return countPlayer('bld', o.building) >= (o.count || 1);
      case 'have': case 'train': return countPlayer('unit', o.unit) >= (o.count || 1);
      case 'destroy': return !tagAlive(o.tag);
      case 'destroyAll': return !G.ents.some(e => !e.dead && e.owner === 1 && e.kind === 'bld' && (!o.types || o.types.includes(e.type)));
      case 'killAll': return !G.ents.some(e => !e.dead && e.owner === 1);
      case 'survive': return G.time >= o.seconds;
      case 'reach': {
        for (const e of G.ents) if (!e.dead && e.owner === 0 && e.kind === 'unit' && (!o.tag || e.tag === o.tag) && (!o.unit || e.type === o.unit) && dist(e.x, e.y, o.x, o.y) <= (o.r || 3)) return true;
        return false;
      }
      case 'rescue': return !G.ents.some(e => !e.dead && e.owner === 2 && e.tag === o.tag);
      case 'gather': return G.stats.gathered >= o.amount;
      case 'protect': return false;
      default: return false;
    }
  }

  function runActions(list) {
    for (const a of [].concat(list || [])) {
      if (a.msg) FC.say && FC.say(a.msg, a.who, a.portrait);
      if (a.spawn) {
        const sp = [].concat(a.spawn);
        for (const s of sp) {
          const isEnemy = !s.owner || s.owner === 'enemy';
          const us = spawnGroup(Object.assign({ guard: !s.attack }, s, isEnemy ? { n: Math.max(1, Math.round((s.n || 1) * G.diff.guards)) } : {}), s.owner || 'enemy');
          if (s.attack) for (const u of us) { u.wave = true; const t = playerTargetFrom(u.x, u.y); if (t) u.order = { t: 'amove', x: t[0], y: t[1] }; }
          if (s.owner === 'player') for (const u of us) u.home = null;
          if (s.tag) G.tagsSeen.add(s.tag);
        }
      }
      if (a.wave) fireWave(a.wave.units, a.wave.from || [[G.W / 2, 1]], a.wave.target);
      if (a.reveal) reveal(a.reveal[0], a.reveal[1], a.reveal[2] || 5);
      if (a.ping) FC.ping && FC.ping(a.ping[0], a.ping[1]);
      if (a.give) { G.res.c += a.give.c || 0; G.res.f += a.give.f || 0; }
      if (a.tech) for (const t of a.tech) G.tech.add(t);
      if (a.objective) { const o = G.objectives.find(x => x.id === a.objective); if (o) o.shown = true; }
      if (a.win) endGame('victory');
      if (a.lose) endGame('defeat', a.lose === true ? null : a.lose);
      if (a.weather) Object.assign(G.weather, a.weather);
      if (a.stopWaves) { if (G.loop) G.loop.until = G.time; }
    }
  }
  FC.runActions = runActions;

  function triggerWhen(w) {
    if (w.time != null && G.time < w.time) return false;
    if (w.objective && !(G.objectives.find(o => o.id === w.objective) || {}).done) return false;
    if (w.objectives && !w.objectives.every(id => (G.objectives.find(o => o.id === id) || {}).done)) return false;
    if (w.destroyed && tagAlive(w.destroyed)) return false;
    if (w.area) {
      const [x, y, r] = w.area; let hit = false;
      for (const e of G.ents) if (!e.dead && e.owner === 0 && e.kind === 'unit' && dist(e.x, e.y, x, y) <= r) { hit = true; break; }
      if (!hit) return false;
    }
    if (w.built && countPlayer('bld', w.built) < 1) return false;
    if (w.have) { for (const t in w.have) if (countPlayer('unit', t) < w.have[t]) return false; }
    if (w.hpBelow) { const e = G.ents.find(x => !x.dead && x.tag === w.hpBelow[0]); if (!e || e.hp / e.maxHp > w.hpBelow[1]) return false; }
    return true;
  }

  function checkObjectives() {
    // rescue: stranded units join when a player unit comes near
    for (const s of G.ents) {
      if (s.dead || s.owner !== 2 || !s.rescue) continue;
      let near = false;
      unitsNear(s.x, s.y, 4.5, e => { if (!e.dead && e.owner === 0 && dist(e.x, e.y, s.x, s.y) < 4.5) near = true; });
      if (near) {
        const tag = s.tag; let n = 0;
        for (const o of G.ents) if (!o.dead && o.owner === 2 && (tag ? o.tag === tag : o === s)) { o.owner = 0; o.rescue = false; o.order = null; o.home = null; n++; }
        FC.toast && FC.toast(n + ' survivor' + (n > 1 ? 's' : '') + ' joined your squad', 'good');
        FC.sfx && FC.sfx('done');
      }
    }
    for (const o of G.objectives) {
      if (o.done || o.failed) continue;
      if (o.type === 'protect') { if (!tagAlive(o.tag)) { o.failed = true; endGame('defeat', o.failText || (o.text + ' — failed')); } continue; }
      if (!o.shown) { if (o.after && (G.objectives.find(x => x.id === o.after) || {}).done) { o.shown = true; FC.toast && FC.toast('New objective: ' + o.text); } else continue; }
      if (objState(o)) {
        o.done = true; FC.toast && FC.toast('Objective complete: ' + o.text, 'good'); FC.sfx && FC.sfx('objective');
        runActions(o.onDone);
      }
    }
    for (const t of G.triggers) if (!t.fired && triggerWhen(t.when || {})) { t.fired = true; runActions(t.do); }
    if (!G.over) {
      const req = G.objectives.filter(o => !o.optional && o.type !== 'protect');
      if (req.length && req.every(o => o.done)) endGame('victory');
      else {
        let alive = 0;
        for (const e of G.ents) if (!e.dead && e.owner === 0 && !e.noCtrl) { alive++; break; }
        if (!alive) endGame('defeat', 'All forces lost');
      }
    }
  }

  function endGame(result, reason) {
    if (G.over) return;
    G.over = { result, reason, at: G.time };
    if (FC.onGameOver) setTimeout(() => FC.onGameOver(result, reason), result === 'victory' ? 1600 : 1200);
  }
  FC.endGame = endGame;

  // ---------------- separation ----------------
  function separate(dt) {
    for (const u of G.ents) {
      if (u.dead || u.kind !== 'unit') continue;
      const air = isAir(u);
      const gathering = u.order && u.order.t === 'gather';
      unitsNear(u.x, u.y, 1.5, o => {
        if (o === u || o.dead || isAir(o) !== air || o.id < u.id) return;
        if (gathering && o.order && o.order.t === 'gather') return;
        const min = u.def.r + o.def.r;
        let dx = o.x - u.x, dy = o.y - u.y, d = Math.hypot(dx, dy);
        if (d >= min) return;
        if (d < 1e-3) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; d = Math.hypot(dx, dy); }
        const push = (min - d) * Math.min(1, dt * 10);
        const um = u.moving && !o.moving ? 0.2 : !u.moving && o.moving ? 0.8 : 0.5;
        const wu = u.script ? 0 : o.script ? 1 : um;
        const wo = 1 - wu;
        const ux = u.x - dx / d * push * wu, uy = u.y - dy / d * push * wu;
        const ox = o.x + dx / d * push * wo, oy = o.y + dy / d * push * wo;
        if (air || passAt(ux, uy)) { u.x = ux; u.y = uy; }
        if (air || passAt(ox, oy)) { o.x = ox; o.y = oy; }
      });
    }
  }

  // ---------------- main tick ----------------
  FC.update = function (dt) {
    if (!G) return;
    G.time += dt;
    if (G.alertT > 0) G.alertT -= dt;
    G.blds = G.ents.filter(e => e.kind === 'bld' && !e.dead);
    rebuildHash();
    for (const e of G.ents) {
      if (e.dead) continue;
      if (e.kind === 'unit') unitUpdate(e, dt);
      else if (e.kind === 'bld') bldUpdate(e, dt);
    }
    separate(dt);
    for (const f of G.fx) f.life += dt;
    G.fx = G.fx.filter(f => f.life < f.max);
    if (G.decals.length > 400) G.decals.splice(0, G.decals.length - 400);
    if ((G.tick.vis -= dt) <= 0) { G.tick.vis = 0.15; updateVision(); }
    if ((G.tick.obj -= dt) <= 0) { G.tick.obj = 0.25; if (!G.over) checkObjectives(); }
    if ((G.tick.ai -= dt) <= 0) { G.tick.ai = 0.5; if (!G.over) aiUpdate(); }
    if (G.ents.some(e => e.dead)) {
      G.ents = G.ents.filter(e => { if (e.dead) { G.byId.delete(e.id); return false; } return true; });
    }
  };

  FC.updateVision = () => updateVision();
  FC._astar = (a, b, c, d) => astar(a, b, c, d);
})(window.FC);
