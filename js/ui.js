// Frontier Command — input (touch, mouse, keyboard), HUD, menus, campaigns, audio, main loop.
'use strict';
(function (FC) {
  const R = FC.R, U = FC.UNITS, B = FC.BUILDINGS, T = FC.TILE;
  const $ = s => document.querySelector(s);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------------- storage ----------------
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } }
  };
  const settings = FC.settings = Object.assign({ difficulty: 'normal', speed: 1, sound: true, edgeScroll: false, zoom: 1, unlockAll: false, effects: true }, store.get('fc.settings.v1', {}));
  const saveSettings = () => store.set('fc.settings.v1', settings);
  let progress = store.get('fc.progress.v1', {});
  let custom = store.get('fc.custom.v1', { campaigns: [], missions: [] });

  // ---------------- UI state ----------------
  const ui = FC.ui = {
    sel: [], groups: {}, mode: null, buildMenu: false, boxMode: false, marks: [], hover: null, box: null,
    lastAlert: null, current: null, paused: false, running: false, lastGroupKey: null, lastGroupT: 0
  };
  let selSetCache = new Set();
  ui.selSet = () => selSetCache;
  ui.selected = () => ui.sel.map(id => FC.G && FC.G.byId.get(id)).filter(e => e && !e.dead);
  function setSel(list) {
    ui.sel = list.map(e => e.id); selSetCache = new Set(ui.sel); ui.buildMenu = false;
    if (ui.mode && ui.mode.t !== 'build') ui.mode = null;
    cardSig = ''; selSig = null;
    if (list.length && list[0].owner === 0) sfx('select');
    if (FC.G) { renderCard(); renderSel(); }
  }
  ui.bottomH = () => { const b = $('#bottom'); return b && !$('#hud').hidden ? b.offsetHeight : 0; };

  // ---------------- audio ----------------
  let actx = null; const lastSfx = {};
  function initAudio() {
    if (actx || !settings.sound) return;
    try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { actx = null; }
  }
  function noiseBuf() {
    if (noiseBuf.b) return noiseBuf.b;
    const b = actx.createBuffer(1, actx.sampleRate * 0.5, actx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return (noiseBuf.b = b);
  }
  function sfx(type, x, y) {
    if (!actx || !settings.sound || ui.paused) return;
    const now = actx.currentTime;
    if (lastSfx[type] && now - lastSfx[type] < 0.07) return;
    let vol = 1;
    if (x != null && FC.G) { if (!FC.onScreen(x, y)) return; }
    lastSfx[type] = now;
    const g = actx.createGain(); g.connect(actx.destination);
    const tone = (f0, f1, dur, wave, v) => {
      const o = actx.createOscillator(); o.type = wave || 'sine'; o.frequency.setValueAtTime(f0, now); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + dur);
      g.gain.setValueAtTime((v || 0.08) * vol, now); g.gain.exponentialRampToValueAtTime(0.0001, now + dur); o.connect(g); o.start(now); o.stop(now + dur + 0.02);
    };
    const noise = (dur, freq, v, q) => {
      const s = actx.createBufferSource(); s.buffer = noiseBuf();
      const f = actx.createBiquadFilter(); f.type = q ? 'bandpass' : 'lowpass'; f.frequency.value = freq; if (q) f.Q.value = q;
      s.connect(f); f.connect(g); g.gain.setValueAtTime(v * vol, now); g.gain.exponentialRampToValueAtTime(0.0001, now + dur); s.start(now); s.stop(now + dur);
    };
    switch (type) {
      case 'bullet': noise(0.06, 3000, 0.05, 1.5); break;
      case 'laser': tone(1400, 500, 0.09, 'square', 0.025); break;
      case 'flame': noise(0.18, 900, 0.05); break;
      case 'shell': case 'grenade': noise(0.25, 400, 0.12); break;
      case 'acid': case 'spine': tone(500, 180, 0.15, 'sine', 0.05); break;
      case 'claw': noise(0.05, 2200, 0.03, 3); break;
      case 'boom': noise(0.35, 300, 0.12); break;
      case 'bigboom': noise(0.8, 200, 0.2); break;
      case 'splat': tone(220, 90, 0.18, 'triangle', 0.05); break;
      case 'select': tone(880, 1200, 0.05, 'sine', 0.03); break;
      case 'order': tone(660, 520, 0.06, 'sine', 0.03); break;
      case 'place': tone(300, 300, 0.12, 'square', 0.03); break;
      case 'done': tone(523, 784, 0.25, 'triangle', 0.06); break;
      case 'objective': tone(392, 784, 0.45, 'triangle', 0.07); break;
      case 'alert': tone(440, 330, 0.3, 'square', 0.04); break;
      case 'error': tone(200, 160, 0.15, 'square', 0.04); break;
      case 'msg': tone(1000, 1000, 0.04, 'square', 0.02); break;
    }
  }
  FC.sfx = sfx;

  // ---------------- toasts, messages, alerts ----------------
  function toast(text, kind) {
    const box = $('#toasts'); if (!box) return;
    const t = el('div', 'toast ' + (kind || ''), esc(text)); box.appendChild(t);
    while (box.children.length > 4) box.firstChild.remove();
    setTimeout(() => t.classList.add('out'), 2600); setTimeout(() => t.remove(), 3200);
  }
  FC.toast = toast;
  const msgQueue = []; let msgTimer = 0;
  FC.say = function (text, who) { msgQueue.push({ text, who: who || 'Command' }); if (!msgTimer) nextMsg(); };
  function nextMsg() {
    const m = msgQueue.shift(); const box = $('#msg');
    if (!m) { box.hidden = true; msgTimer = 0; return; }
    box.hidden = false; box.querySelector('.who').textContent = m.who; box.querySelector('.text').textContent = m.text;
    box.classList.remove('in'); void box.offsetWidth; box.classList.add('in');
    sfx('msg');
    msgTimer = setTimeout(nextMsg, Math.max(4500, m.text.length * 60));
  }
  $('#msg') && $('#msg').addEventListener('click', () => { clearTimeout(msgTimer); nextMsg(); });
  FC.alert = function (text, x, y) { toast(text, 'bad'); FC.ping(x, y); ui.lastAlert = [x, y]; sfx('alert'); };
  FC.ping = function (x, y, col) { if (FC.G) FC.G.pings.push({ x, y, t: performance.now() / 1000, col }); };

  // ---------------- picking ----------------
  function pickEnt(wx, wy, touch) {
    const G = FC.G; const pad = touch ? 0.45 : 0.15;
    let best = null, bd = 1e9;
    for (const e of G.ents) {
      if (e.dead || e.kind !== 'unit') continue;
      if (e.owner === 1 && !FC.visible(e)) continue;
      if (e.owner === 2 && G.vis[Math.floor(e.y) * G.W + Math.floor(e.x)] === 0) continue;
      const ey = e.def.air ? e.y - 0.5 : e.y;
      const d = FC.dist(wx, wy, e.x, ey);
      if (d < e.def.r + pad && d < bd) { bd = d; best = e; }
    }
    if (best) return best;
    for (const e of G.ents) {
      if (e.dead || e.kind === 'unit') continue;
      if (e.kind === 'bld' && e.owner === 1 && !e.seen) continue;
      if (e.kind === 'res' && G.vis[Math.floor(FC.cy(e)) * G.W + Math.floor(FC.cx(e))] === 0) continue;
      const p = touch ? 0.25 : 0;
      if (wx >= e.x - p && wx <= e.x + e.size + p && wy >= e.y - p && wy <= e.y + e.size + p) {
        if (e.kind === 'res' && e.ext) continue;
        return e;
      }
    }
    return null;
  }

  // ---------------- commands ----------------
  const ownUnits = () => ui.selected().filter(e => e.owner === 0 && e.kind === 'unit' && !e.noCtrl);
  const ownBlds = () => ui.selected().filter(e => e.owner === 0 && e.kind === 'bld');

  function mark(x, y, col) { ui.marks.push({ x, y, t: performance.now() / 1000, col }); }

  function smartCommand(wx, wy, target, queue) {
    const units = ownUnits();
    const blds = ownBlds();
    if (!units.length && blds.length) {
      for (const b of blds) if (b.def.trains) b.rally = target && target.kind === 'res' ? [FC.cx(target), FC.cy(target), target.id] : target && target.kind === 'bld' && target.type === 'extractor' && target.owner === 0 ? [FC.cx(target), FC.cy(target), target.id] : [wx, wy];
      mark(wx, wy, '#7dff8a'); sfx('order'); return true;
    }
    if (!units.length) return false;
    if (target && FC.hostile(0, target.owner)) {
      FC.issue(units, { t: 'attack', id: target.id, tx: FC.cx(target), ty: FC.cy(target) }, queue);
      mark(FC.cx(target), FC.cy(target), '#ff6a5a');
    } else if (target && (target.kind === 'res' && target.type === 'crystal' || (target.kind === 'bld' && target.type === 'extractor' && target.owner === 0 && target.done))) {
      const workers = units.filter(u => u.def.worker), others = units.filter(u => !u.def.worker);
      if (workers.length) FC.issue(workers, { t: 'gather', id: target.id, phase: 'go', tx: FC.cx(target), ty: FC.cy(target) });
      if (others.length) FC.issue(others, { t: 'move', x: wx, y: wy }, queue);
      mark(FC.cx(target), FC.cy(target), '#7fe0ff');
    } else if (target && target.kind === 'bld' && target.owner === 0 && !target.done) {
      const workers = units.filter(u => u.def.worker), others = units.filter(u => !u.def.worker);
      if (workers.length) FC.issue(workers, { t: 'construct', id: target.id, tx: FC.cx(target), ty: FC.cy(target) });
      if (others.length) FC.issue(others, { t: 'move', x: wx, y: wy }, queue);
      mark(FC.cx(target), FC.cy(target), '#ffd47a');
    } else if (target && target.kind === 'bld' && target.owner === 0 && target.def.dropoff && units.some(u => u.carry > 0)) {
      const carriers = units.filter(u => u.carry > 0);
      for (const u of carriers) { u.order = { t: 'gather', id: u.lastGather || 0, phase: 'return' }; }
      mark(wx, wy, '#7dff8a');
    } else {
      FC.issue(units, { t: 'move', x: wx, y: wy }, queue);
      mark(wx, wy, '#7dff8a');
    }
    sfx('order');
    return true;
  }

  function execMode(wx, wy, target, keep) {
    const m = ui.mode; if (!m) return;
    const units = ownUnits();
    if (m.t === 'amove') {
      if (target && FC.hostile(0, target.owner)) FC.issue(units, { t: 'attack', id: target.id, tx: FC.cx(target), ty: FC.cy(target) }, keep);
      else FC.issue(units, { t: 'amove', x: wx, y: wy }, keep);
      mark(wx, wy, '#ff6a5a'); sfx('order');
    } else if (m.t === 'move') {
      FC.issue(units, { t: 'move', x: wx, y: wy }, keep); mark(wx, wy, '#7dff8a'); sfx('order');
    } else if (m.t === 'rally') {
      for (const b of ownBlds()) b.rally = target && (target.kind === 'res' || target.type === 'extractor') ? [FC.cx(target), FC.cy(target), target.id] : [wx, wy];
      mark(wx, wy, '#7dff8a'); sfx('order');
    } else if (m.t === 'build') {
      const p = buildSpot(m.type, wx, wy);
      const workers = units.filter(u => u.def.worker);
      if (!workers.length) { ui.mode = null; return; }
      workers.sort((a, b) => FC.dist(a.x, a.y, wx, wy) - FC.dist(b.x, b.y, wx, wy));
      const w = workers.find(u => !u.order || u.order.t !== 'build') || workers[0];
      const err = FC.orderBuild(w, m.type, p[0], p[1]);
      if (err) { toast(err, 'bad'); sfx('error'); return; }
      sfx('place'); mark(p[0] + B[m.type].size / 2, p[1] + B[m.type].size / 2, '#ffd47a');
      if (keep) return;
    }
    ui.mode = null; cardSig = '';
  }

  function buildSpot(type, wx, wy) {
    const def = B[type];
    if (def.onVent) { const v = FC.ventAt(wx, wy); if (v) return [v.x, v.y]; }
    return [Math.round(wx - def.size / 2), Math.round(wy - def.size / 2)];
  }

  function selectTap(e, add, dbl) {
    if (!e) return;
    if (dbl && e.owner === 0) {
      const same = FC.G.ents.filter(o => !o.dead && o.owner === 0 && o.type === e.type && o.kind === e.kind && FC.onScreen(FC.cx(o), FC.cy(o)));
      setSel(same); return;
    }
    if (add && e.owner === 0) {
      const cur = ui.selected().filter(o => o.owner === 0);
      if (ui.sel.includes(e.id)) setSel(cur.filter(o => o !== e)); else setSel(cur.concat([e]));
      return;
    }
    setSel([e]);
  }

  function boxSelect(x0, y0, x1, y1, add) {
    const G = FC.G;
    const minx = Math.min(x0, x1), maxx = Math.max(x0, x1), miny = Math.min(y0, y1), maxy = Math.max(y0, y1);
    const hits = G.ents.filter(e => {
      if (e.dead || e.kind !== 'unit' || e.owner !== 0) return false;
      const [sx, sy] = R.toScreen(e.x, e.def.air ? e.y - 0.5 : e.y);
      return sx >= minx && sx <= maxx && sy >= miny && sy <= maxy;
    });
    if (!hits.length) return;
    const army = hits.filter(e => !e.def.worker && !e.noCtrl);
    let pick = army.length ? army : hits.filter(e => !e.noCtrl);
    if (!pick.length) pick = hits;
    if (add) pick = ui.selected().filter(o => o.owner === 0).concat(pick.filter(p => !ui.sel.includes(p.id)));
    setSel(pick);
  }

  // ---------------- pointer input ----------------
  const pointers = new Map();
  let gesture = null; // {type:'pan'|'box'|'pinch'|'tap'}
  let lastTap = { t: 0, x: 0, y: 0 };
  let longTimer = 0;

  function canvasXY(e) { const r = $('#view').getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }

  function onDown(e) {
    if (!FC.G || !ui.running) return;
    initAudio();
    const cv = $('#view');
    try { cv.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    const [x, y] = canvasXY(e);
    pointers.set(e.pointerId, { x, y, sx: x, sy: y, type: e.pointerType, button: e.button, t: performance.now() });
    clearTimeout(longTimer);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      gesture = { type: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, zoom: FC.G.cam.zoom, world: R.toWorld((a.x + b.x) / 2, (a.y + b.y) / 2) };
      ui.box = null;
      return;
    }
    if (pointers.size > 2) return;
    if (e.pointerType === 'mouse') {
      if (e.button === 1) gesture = { type: 'pan', lx: x, ly: y };
      else if (e.button === 2) gesture = { type: 'rclick' };
      else gesture = { type: 'maybe', button: 0 };
    } else {
      gesture = { type: ui.boxMode ? 'box' : 'maybe' };
      if (ui.boxMode) ui.box = { x0: x, y0: y, x1: x, y1: y };
      else longTimer = setTimeout(() => {
        if (gesture && gesture.type === 'maybe' && pointers.size === 1) {
          const p = [...pointers.values()][0];
          gesture = { type: 'box' }; ui.box = { x0: p.sx, y0: p.sy, x1: p.x, y1: p.y };
          if (navigator.vibrate) try { navigator.vibrate(15); } catch (_) { /* ignore */ }
        }
      }, 420);
    }
    e.preventDefault();
  }

  function onMove(e) {
    if (!FC.G) return;
    const [x, y] = canvasXY(e);
    if (e.pointerType === 'mouse') { ui.hover = R.toWorld(x, y); ui.mouseXY = [x, y]; }
    const p = pointers.get(e.pointerId); if (!p) return;
    const dx = x - p.x, dy = y - p.y; p.x = x; p.y = y;
    if (!gesture) return;
    if (gesture.type === 'pinch' && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      setZoom(gesture.zoom * d / Math.max(10, gesture.d));
      const s = T * FC.G.cam.zoom;
      FC.G.cam.x = gesture.world[0] - mx / s; FC.G.cam.y = gesture.world[1] - my / s; R.clampCam();
      return;
    }
    const moved = Math.hypot(x - p.sx, y - p.sy);
    if (gesture.type === 'maybe' && moved > (p.type === 'mouse' ? 6 : 12)) {
      clearTimeout(longTimer);
      if (p.type === 'mouse') { gesture = { type: 'box' }; ui.box = { x0: p.sx, y0: p.sy, x1: x, y1: y }; }
      else gesture = { type: 'pan' };
    }
    if (gesture.type === 'pan') {
      const s = T * FC.G.cam.zoom; FC.G.cam.x -= dx / s; FC.G.cam.y -= dy / s; R.clampCam();
    } else if (gesture.type === 'box' && ui.box) { ui.box.x1 = x; ui.box.y1 = y; }
    if (p.type !== 'mouse' && ui.mode && ui.mode.t === 'build') ui.hover = R.toWorld(x, y);
  }

  function onUp(e) {
    const p = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    clearTimeout(longTimer);
    if (!p || !FC.G) { if (!pointers.size) gesture = null; return; }
    const [x, y] = canvasXY(e);
    const g = gesture;
    if (g && g.type === 'pinch') { if (!pointers.size) gesture = null; else gesture = { type: 'none' }; return; }
    if (!pointers.size) gesture = null;
    if (!g) return;
    const touch = p.type !== 'mouse';
    if (g.type === 'box' && ui.box) {
      const b = ui.box; ui.box = null;
      if (Math.abs(b.x1 - b.x0) + Math.abs(b.y1 - b.y0) > 8) boxSelect(b.x0, b.y0, b.x1, b.y1, e.shiftKey);
      else if (touch) tap(x, y, { touch, shift: e.shiftKey });
      if (ui.boxMode && touch) { ui.boxMode = false; refreshTools(); }
      return;
    }
    if (g.type === 'maybe') tap(x, y, { touch, shift: e.shiftKey, button: 0 });
    else if (g.type === 'rclick') {
      if (ui.mode) { ui.mode = null; cardSig = ''; return; }
      const [wx, wy] = R.toWorld(x, y);
      smartCommand(wx, wy, pickEnt(wx, wy, false), e.shiftKey);
    }
  }

  function tap(x, y, o) {
    const [wx, wy] = R.toWorld(x, y);
    const now = performance.now();
    const dbl = now - lastTap.t < 330 && Math.hypot(x - lastTap.x, y - lastTap.y) < 24;
    lastTap = { t: dbl ? 0 : now, x, y };
    const target = pickEnt(wx, wy, o.touch);
    if (ui.mode) { execMode(wx, wy, target, o.shift); return; }
    if (!o.touch) { // mouse left click
      if (target) selectTap(target, o.shift, dbl);
      else if (!o.shift) setSel([]);
      return;
    }
    // touch: tap is select OR command, depending on context
    const units = ownUnits(), blds = ownBlds();
    if (target) {
      const hostile = FC.hostile(0, target.owner);
      const workerSel = units.some(u => u.def.worker);
      if (hostile && units.length) { smartCommand(wx, wy, target); return; }
      if (target.kind === 'res' && (workerSel || (blds.length && !units.length))) { smartCommand(wx, wy, target); return; }
      if (target.kind === 'bld' && target.owner === 0 && workerSel && (!target.done || (target.type === 'extractor'))) { smartCommand(wx, wy, target); return; }
      if (dbl && target.owner === 0) { selectTap(target, false, true); return; }
      if (units.length && target.owner === 0 && target.kind === 'unit' && ui.sel.includes(target.id) && units.length > 1) { setSel([target]); return; }
      selectTap(target, o.shift, false); return;
    }
    if (units.length || blds.some(b => b.def.trains)) { smartCommand(wx, wy, null); return; }
  }

  function setZoom(z) {
    const G = FC.G; const vs = R.viewSize();
    const minZ = Math.max(0.45, Math.min(vs[0] / (G.W * T), vs[1] / (G.H * T)));
    G.cam.zoom = Math.max(minZ, Math.min(2.2, z));
  }
  function zoomAt(factor, sx, sy) {
    const G = FC.G; const before = R.toWorld(sx, sy);
    setZoom(G.cam.zoom * factor);
    const s = T * G.cam.zoom; G.cam.x = before[0] - sx / s; G.cam.y = before[1] - sy / s; R.clampCam();
  }

  function onWheel(e) {
    if (!FC.G || !ui.running) return;
    e.preventDefault();
    const [x, y] = canvasXY(e);
    const trackpadPan = !e.ctrlKey && (Math.abs(e.deltaX) > 0.5 || (e.deltaMode === 0 && Math.abs(e.deltaY) < 40 && e.deltaY % 1 !== 0));
    if (trackpadPan) { const s = T * FC.G.cam.zoom; FC.G.cam.x += e.deltaX / s; FC.G.cam.y += e.deltaY / s; R.clampCam(); }
    else zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), x, y);
  }

  // minimap
  function miniEvent(e, down) {
    if (!FC.G) return;
    const mc = $('#minimap'), r = mc.getBoundingClientRect();
    const k = mc.width / r.width;
    const [wx, wy] = R.miniToWorld((e.clientX - r.left) * k, (e.clientY - r.top) * k);
    if (down && (e.button === 2 || ui.mode)) {
      if (ui.mode) execMode(wx, wy, null, e.shiftKey);
      else smartCommand(wx, wy, null, e.shiftKey);
      return false;
    }
    FC.centerCam(wx, wy);
    return true;
  }

  // ---------------- keyboard ----------------
  const keys = new Set();
  let currentButtons = [];
  function onKey(e) {
    if (e.target && (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT')) return;
    const k = e.key;
    if (!ui.running || !FC.G) return;
    initAudio();
    if (k === 'Escape') {
      const escBtn = currentButtons.find(b => b && b.key === 'ESCAPE');
      if (ui.paused) closePause();
      else if (ui.mode) { ui.mode = null; cardSig = ''; }
      else if (ui.buildMenu) { ui.buildMenu = false; cardSig = ''; }
      else if (escBtn) pressButton(escBtn);
      else openPause();
      e.preventDefault(); return;
    }
    if (ui.paused) { if (k === 'p' || k === 'P') closePause(); return; }
    if (k.startsWith('Arrow')) { keys.add(k); e.preventDefault(); return; }
    if (/^[0-9]$/.test(k)) {
      const d = k;
      if (e.ctrlKey || e.metaKey) { ui.groups[d] = ui.sel.slice(); toast('Group ' + d + ' set'); e.preventDefault(); return; }
      if (e.shiftKey) { ui.groups[d] = [...new Set((ui.groups[d] || []).concat(ui.sel))]; toast('Added to group ' + d); return; }
      const g = (ui.groups[d] || []).map(id => FC.G.byId.get(id)).filter(x => x && !x.dead);
      if (g.length) {
        const now = performance.now();
        if (ui.lastGroupKey === d && now - ui.lastGroupT < 400) centerOn(g);
        ui.lastGroupKey = d; ui.lastGroupT = now; setSel(g);
      }
      return;
    }
    if (k === 'F1' || k === '`') { selectIdleWorker(); e.preventDefault(); return; }
    if (k === 'F2') { selectArmy(); e.preventDefault(); return; }
    if (k === ' ') { if (ui.lastAlert) FC.centerCam(ui.lastAlert[0], ui.lastAlert[1]); else if (ui.sel.length) centerOn(ui.selected()); e.preventDefault(); return; }
    if (k === '+' || k === '=') { const vs = R.viewSize(); zoomAt(1.15, vs[0] / 2, vs[1] / 2); return; }
    if (k === '-' || k === '_') { const vs = R.viewSize(); zoomAt(1 / 1.15, vs[0] / 2, vs[1] / 2); return; }
    if (k === 'p' || k === 'P') { openPause(); return; }
    if (k === 'Backspace') { const b = ownBlds()[0]; if (b) { FC.cancelQueue(b); cardSig = ''; } e.preventDefault(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const up = k.toUpperCase();
    const btn = currentButtons.find(b => b && b.key === up);
    if (btn) { pressButton(btn, e.shiftKey); e.preventDefault(); }
  }
  function onKeyUp(e) { keys.delete(e.key); }

  function centerOn(list) { if (!list.length) return; let x = 0, y = 0; for (const e of list) { x += FC.cx(e); y += FC.cy(e); } FC.centerCam(x / list.length, y / list.length); }
  function selectIdleWorker() {
    const G = FC.G;
    const idle = G.ents.filter(e => !e.dead && e.owner === 0 && e.kind === 'unit' && e.def.worker && !e.order);
    if (!idle.length) { toast('No idle Engineers'); return; }
    ui.idleIdx = ((ui.idleIdx || 0) + 1) % idle.length;
    const w = idle[ui.idleIdx]; setSel([w]); FC.centerCam(w.x, w.y);
  }
  function selectArmy() {
    const army = FC.G.ents.filter(e => !e.dead && e.owner === 0 && e.kind === 'unit' && !e.def.worker && !e.noCtrl);
    if (!army.length) { toast('No army units'); return; }
    setSel(army);
  }
  function goBase() {
    const hub = FC.G.ents.find(e => !e.dead && e.owner === 0 && e.kind === 'bld' && e.type === 'hub') || FC.G.ents.find(e => !e.dead && e.owner === 0 && e.kind === 'bld');
    if (hub) { FC.centerCam(FC.cx(hub), FC.cy(hub)); setSel([hub]); }
    else { const u = FC.G.ents.find(e => !e.dead && e.owner === 0 && e.kind === 'unit'); if (u) FC.centerCam(u.x, u.y); }
  }

  // ---------------- command card ----------------
  let cardSig = '';
  function buildButtons() {
    const G = FC.G; const out = new Array(12).fill(null);
    const units = ownUnits(), blds = ownBlds();
    const afford = c => G.res.c >= c[0] && G.res.f >= c[1];
    if (units.length) {
      const workers = units.some(u => u.def.worker);
      if (ui.buildMenu && workers) {
        let i = 0;
        for (const t of FC.PLAYER_BUILD_ORDER) {
          if (!G.tech.has(t)) continue;
          const d = B[t], ok = FC.reqMet(d.req);
          out[i++] = { key: d.hotkey, label: d.name, icon: R.icon('b', t), cost: d.cost, disabled: !ok, why: ok ? (afford(d.cost) ? '' : 'Not enough resources') : 'Requires ' + B[d.req].name, desc: d.desc, act: () => { ui.mode = { t: 'build', type: t }; ui.buildMenu = false; ui.hover = ui.hover || R.toWorld(R.viewSize()[0] / 2, (R.viewSize()[1] - ui.bottomH()) / 2); toast(d.onVent ? 'Tap a flux vent' : 'Tap where to build ' + d.name); } };
        }
        out[11] = { key: 'ESCAPE', keyLabel: 'Esc', label: 'Back', glyph: '↩', act: () => { ui.buildMenu = false; } };
        return out;
      }
      out[0] = { key: 'M', label: 'Move', glyph: '➜', active: ui.mode && ui.mode.t === 'move', act: () => { ui.mode = { t: 'move' }; } };
      out[1] = { key: 'S', label: 'Stop', glyph: '■', act: () => { for (const u of units) { u.order = null; u.path = null; u.target = 0; } } };
      out[2] = { key: 'H', label: 'Hold', glyph: '⛉', act: () => { for (const u of units) { u.order = { t: 'hold' }; u.path = null; } } };
      if (units.some(u => u.def.weapon)) out[3] = { key: 'A', label: 'Attack', glyph: '⚔', active: ui.mode && ui.mode.t === 'amove', desc: 'Attack-move: units fight anything they meet on the way.', act: () => { ui.mode = { t: 'amove' }; } };
      if (workers) {
        out[4] = { key: 'B', label: 'Build', glyph: '⚒', desc: 'Open the build menu.', act: () => { ui.buildMenu = true; } };
        out[5] = { key: 'G', label: 'Gather', glyph: '◆', desc: 'Send to the nearest crystals.', act: () => {
          const w = units.filter(u => u.def.worker); const c = w[0];
          let best = null, bd = 1e9; for (const r of G.ents) if (r.kind === 'res' && r.type === 'crystal' && !r.dead && G.vis[r.y * G.W + r.x]) { const d = FC.dist(c.x, c.y, r.x, r.y); if (d < bd) { bd = d; best = r; } }
          if (best) FC.issue(w, { t: 'gather', id: best.id, phase: 'go', tx: best.x, ty: best.y }); else toast('No crystals found nearby', 'bad');
        } };
      }
      return out;
    }
    if (blds.length) {
      const b = blds[0];
      if (!b.done) { out[11] = { key: 'ESCAPE', keyLabel: 'Esc', label: 'Cancel', glyph: '✕', desc: 'Cancel construction (75% refund).', act: () => { FC.cancelConstruction(b); setSel([]); } }; return out; }
      let i = 0;
      for (const t of b.def.trains || []) {
        if (!G.tech.has(t)) continue;
        const d = U[t], ok = FC.reqMet(d.req);
        out[i++] = { key: d.hotkey, label: d.name, icon: R.icon('u', t), cost: d.cost, supply: d.supply, disabled: !ok, why: ok ? '' : 'Requires ' + B[d.req].name, desc: d.desc, act: (shift) => {
          const same = blds.filter(x => x.type === b.type && x.done).sort((p, q) => p.queue.length - q.queue.length);
          const n = shift ? 5 : 1;
          for (let k = 0; k < n; k++) { const err = FC.train(same[0], t); if (err) { toast(err, 'bad'); sfx('error'); break; } same.sort((p, q) => p.queue.length - q.queue.length); }
        } };
      }
      for (const r of b.def.research || []) {
        const Rr = FC.RESEARCH[r], lvl = G.up[r] + (G.researching[r] ? 1 : 0), maxed = lvl >= Rr.max;
        out[i++] = { key: Rr.hotkey, label: Rr.name + (maxed ? ' (max)' : ' ' + (lvl + 1)), glyph: r === 'weapons' ? '✦' : '⛨', cost: maxed ? null : Rr.levels[lvl].slice(0, 2), disabled: maxed || G.researching[r], why: maxed ? 'Fully researched' : G.researching[r] ? 'Researching…' : '', desc: Rr.desc, act: () => { const err = FC.research(b, r); if (err) { toast(err, 'bad'); sfx('error'); } } };
      }
      if (b.def.trains) out[8] = { key: 'Y', label: 'Rally', glyph: '⚑', desc: 'Set where new units go. Tap a crystal to send new Engineers to mine.', active: ui.mode && ui.mode.t === 'rally', act: () => { ui.mode = { t: 'rally' }; } };
      if (b.queue.length) out[11] = { key: 'ESCAPE', keyLabel: 'Esc', label: 'Cancel', glyph: '✕', desc: 'Cancel the last item in the queue.', act: () => FC.cancelQueue(b) };
    }
    return out;
  }

  function pressButton(btn, shift) {
    if (!btn || btn.disabled) { if (btn && btn.why) { toast(btn.why, 'bad'); sfx('error'); } return; }
    btn.act(shift); cardSig = ''; sfx('select');
    renderCard();
  }

  function renderCard() {
    if (!FC.G) return;
    const btns = buildButtons();
    const G = FC.G;
    const sig = JSON.stringify(btns.map(b => b && [b.label, b.disabled, b.active, b.cost && (G.res.c >= b.cost[0] && G.res.f >= b.cost[1])])) + (ui.mode ? ui.mode.t : '');
    currentButtons = btns;
    if (sig === cardSig) return;
    cardSig = sig;
    const card = $('#card'); card.innerHTML = '';
    btns.forEach((b, i) => {
      const d = el('button', 'cbtn' + (b ? '' : ' empty'));
      d.type = 'button';
      if (b) {
        const poor = b.cost && (G.res.c < b.cost[0] || G.res.f < b.cost[1]);
        if (b.disabled) d.classList.add('disabled');
        if (poor) d.classList.add('poor');
        if (b.active) d.classList.add('active');
        d.innerHTML = (b.icon ? `<img src="${b.icon}" alt="">` : `<span class="glyph">${b.glyph || ''}</span>`) +
          `<span class="hk">${esc(b.keyLabel || b.key)}</span>` +
          `<span class="lbl">${esc(b.label)}</span>` +
          (b.cost ? `<span class="cost"><i class="c"></i>${b.cost[0]}${b.cost[1] ? `<i class="f"></i>${b.cost[1]}` : ''}</span>` : '');
        d.setAttribute('aria-label', b.label);
        d.addEventListener('click', ev => { ev.preventDefault(); initAudio(); pressButton(b, ev.shiftKey); renderCard(); });
        d.addEventListener('pointerenter', ev => { if (ev.pointerType === 'mouse') showTip(b, d); });
        d.addEventListener('pointerleave', hideTip);
      } else d.disabled = true;
      card.appendChild(d);
    });
  }
  function showTip(b, anchor) {
    const tip = $('#tip');
    tip.innerHTML = `<b>${esc(b.label)}</b> <span class="hk2">${esc(b.keyLabel || b.key)}</span>` + (b.cost ? `<div class="tcost"><i class="c"></i>${b.cost[0]} <i class="f"></i>${b.cost[1]}${b.supply ? ` · supply ${b.supply}` : ''}</div>` : '') + (b.desc ? `<div>${esc(b.desc)}</div>` : '') + (b.why ? `<div class="why">${esc(b.why)}</div>` : '');
    tip.hidden = false;
    const r = anchor.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(window.innerWidth - tip.offsetWidth - 8, r.left + r.width / 2 - tip.offsetWidth / 2)) + 'px';
    tip.style.top = (r.top - tip.offsetHeight - 8) + 'px';
  }
  function hideTip() { $('#tip').hidden = true; }

  // ---------------- selection panel ----------------
  let selSig = null;
  function renderSel() {
    const G = FC.G; const list = ui.selected();
    if (list.length !== ui.sel.length) { ui.sel = list.map(e => e.id); selSetCache = new Set(ui.sel); cardSig = ''; }
    const p = $('#selPanel');
    const sig = list.map(e => e.id + ':' + e.owner + ':' + (e.queue ? e.queue.map(q => q.type).join(',') : '') + (e.done === false ? 'b' : '')).join('|');
    if (sig !== selSig) {
      selSig = sig;
      p.innerHTML = '';
      if (!list.length) {
        p.innerHTML = `<div class="hint">${ui.touch ? 'Tap a unit to select it. Long-press and drag to select a group.' : 'Click a unit to select. Drag to box-select. Right-click to command.'}</div>`;
      } else if (list.length === 1) {
        const e = list[0];
        const kind = e.kind === 'unit' ? 'u' : e.kind === 'bld' ? 'b' : null;
        const icon = kind ? R.icon(kind, e.type) : '';
        const owner = e.owner === 0 ? 'Coalition' : e.owner === 1 ? 'The Rime' : e.owner === 2 ? 'Stranded — move a unit close to rescue' : 'Resource';
        p.innerHTML = `<div class="single"><div class="portrait ${e.owner === 1 ? 'en' : ''}">${icon ? `<img src="${icon}" alt="">` : `<span class="glyph res-${e.type}">◆</span>`}</div>
          <div class="info"><div class="nm">${esc(e.def.name)}</div><div class="own">${esc(owner)}</div>
          <div class="hpline" data-hp></div><div class="extra" data-extra></div><div class="queue" data-queue></div></div></div>`;
        if (e.kind === 'bld' && e.queue && e.owner === 0) {
          const q = p.querySelector('[data-queue]');
          e.queue.forEach((it, i) => {
            const qb = el('button', 'qitem'); qb.type = 'button';
            qb.innerHTML = it.kind === 'unit' ? `<img src="${R.icon('u', it.type)}" alt=""><span class="bar"><span></span></span>` : `<span class="glyph">${it.type === 'weapons' ? '✦' : '⛨'}</span><span class="bar"><span></span></span>`;
            qb.title = 'Cancel'; qb.addEventListener('click', () => { FC.cancelQueue(e, i); selSig = ''; cardSig = ''; });
            q.appendChild(qb);
          });
        }
      } else {
        const grid = el('div', 'multi');
        list.slice(0, 32).forEach(e => {
          const b = el('button', 'mini'); b.type = 'button';
          b.innerHTML = `<img src="${R.icon(e.kind === 'unit' ? 'u' : 'b', e.type)}" alt=""><span class="hb"><span></span></span>`;
          b.dataset.id = e.id;
          b.addEventListener('click', ev => { if (ev.shiftKey) setSel(ui.selected().filter(o => o !== e)); else setSel([e]); });
          grid.appendChild(b);
        });
        if (list.length > 32) grid.appendChild(el('div', 'more', '+' + (list.length - 32)));
        p.appendChild(grid);
      }
    }
    // live values
    if (list.length === 1) {
      const e = list[0];
      const hp = p.querySelector('[data-hp]');
      if (hp) {
        if (e.kind === 'res') hp.textContent = e.type === 'vent' ? `${Math.ceil(e.amount)} flux left` : `${Math.ceil(e.amount)} crystals left`;
        else {
          const armor = (e.def.armor || 0) + (e.owner === 0 ? G.up.armor : 0);
          const w = e.def.weapon;
          hp.innerHTML = `<span class="hpn">${Math.ceil(e.hp)} / ${Math.ceil(e.maxHp)}</span> <span class="stat">Armor ${armor}</span>` + (w ? ` <span class="stat">Dmg ${w.dmg + (e.owner === 0 ? G.up.weapons * (w.up || 1) : 0)}${w.splash ? ' splash' : ''}</span> <span class="stat">${w.a && w.g ? 'Ground+Air' : w.a ? 'Air only' : 'Ground only'}</span>` : '');
        }
      }
      const ex = p.querySelector('[data-extra]');
      if (ex) {
        let t = '';
        if (e.kind === 'bld' && !e.done) t = `Building… ${Math.floor(e.prog * 100)}%` + (FC.G.ents.some(u => u.order && u.order.t === 'construct' && u.order.id === e.id) ? '' : ' — paused, send an Engineer');
        else if (e.kind === 'bld' && e.def.supplyGive) t = `Provides ${e.def.supplyGive} supply`;
        else if (e.type === 'extractor' && e.vent) { const v = G.byId.get(e.vent); t = v ? `${Math.ceil(v.amount)} flux left` : ''; }
        else if (e.kind === 'unit' && e.carry) t = `Carrying ${e.carry} ${e.carryType === 'f' ? 'flux' : 'crystals'}`;
        else if (e.script) t = e.halted ? 'Halted — enemies nearby!' : e.script.done ? 'Arrived' : G.time < e.script.startAt ? 'Preparing to move out' : 'Moving';
        else if (e.kind === 'unit' && e.order) t = { move: 'Moving', amove: 'Attacking', attack: 'Attacking', gather: 'Gathering', build: 'Going to build', construct: 'Constructing', hold: 'Holding position' }[e.order.t] || '';
        ex.textContent = t;
      }
      if (e.queue) {
        const items = p.querySelectorAll('.qitem .bar span');
        e.queue.forEach((q, i) => { if (items[i]) items[i].style.width = (i === 0 ? Math.min(100, q.t / q.time * 100) : 0) + '%'; });
      }
    } else if (list.length > 1) {
      p.querySelectorAll('.mini').forEach(b => {
        const e = G.byId.get(+b.dataset.id); if (!e) return;
        const f = e.hp / e.maxHp; const s = b.querySelector('.hb span');
        s.style.width = (f * 100) + '%'; s.style.background = f > 0.6 ? '#6ee07a' : f > 0.3 ? '#f0c64a' : '#f0574a';
      });
    }
  }

  // ---------------- HUD ----------------
  function renderTop() {
    const G = FC.G; const s = FC.supply();
    $('#rC').textContent = Math.floor(G.res.c);
    $('#rF').textContent = Math.floor(G.res.f);
    const sEl = $('#rS'); sEl.textContent = s.used + '/' + s.cap; sEl.parentElement.classList.toggle('capped', s.used >= s.cap && s.cap < 200);
    const t = Math.floor(G.time); $('#clock').textContent = Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
    const surv = G.objectives.find(o => o.type === 'survive' && o.shown && !o.done);
    const tm = $('#timer');
    if (surv) { const left = Math.max(0, Math.ceil(surv.seconds - G.time)); tm.hidden = false; tm.textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0'); }
    else tm.hidden = true;
  }
  let objSig = '';
  function renderObjectives() {
    const G = FC.G;
    const sig = G.objectives.map(o => o.shown + '' + o.done + o.failed).join();
    if (sig === objSig) return; objSig = sig;
    const list = $('#objList'); list.innerHTML = '';
    for (const o of G.objectives) {
      if (!o.shown) continue;
      const li = el('li', (o.done ? 'done' : '') + (o.optional ? ' opt' : '') + (o.failed ? ' failed' : ''), (o.optional ? '<span class="tag">Optional</span> ' : '') + esc(o.text));
      list.appendChild(li);
    }
  }
  function refreshTools() {
    document.querySelectorAll('#tools [data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === 'box' && ui.boxMode));
  }

  // world/screen overlays called by renderer
  ui.drawWorldOverlay = function (ctx, T, time) {
    const G = FC.G; const now = performance.now() / 1000;
    for (const b of ownBlds()) if (b.rally) {
      ctx.strokeStyle = 'rgba(125,255,138,0.6)'; ctx.lineWidth = 1.5; ctx.setLineDash([6, 5]);
      ctx.beginPath(); ctx.moveTo(FC.cx(b) * T, FC.cy(b) * T); ctx.lineTo(b.rally[0] * T, b.rally[1] * T); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#7dff8a'; ctx.fillRect(b.rally[0] * T - 1, b.rally[1] * T - 16, 2, 16); ctx.beginPath(); ctx.moveTo(b.rally[0] * T + 1, b.rally[1] * T - 16); ctx.lineTo(b.rally[0] * T + 11, b.rally[1] * T - 12); ctx.lineTo(b.rally[0] * T + 1, b.rally[1] * T - 8); ctx.fill();
    }
    // order waypoints for selected units
    for (const u of ownUnits()) {
      let o = u.order, px = u.x, py = u.y, n = 0;
      if (!o || !(o.next)) continue;
      ctx.strokeStyle = 'rgba(125,255,138,0.35)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(px * T, py * T);
      while (o && n++ < 8) { if (o.x != null) ctx.lineTo(o.x * T, o.y * T); o = o.next; }
      ctx.stroke();
    }
    ui.marks = ui.marks.filter(m => now - m.t < 0.6);
    for (const m of ui.marks) {
      const k = (now - m.t) / 0.6;
      ctx.strokeStyle = m.col; ctx.globalAlpha = 1 - k; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(m.x * T, m.y * T, 14 * (1 - k * 0.6), 9 * (1 - k * 0.6), 0, 0, 7); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (ui.mode && ui.mode.t === 'build' && ui.hover) {
      const t = ui.mode.type, d = B[t];
      const [bx, by] = buildSpot(t, ui.hover[0], ui.hover[1]);
      const ok = FC.canPlace(t, bx, by);
      for (let y = by; y < by + d.size; y++) for (let x = bx; x < bx + d.size; x++) {
        const good = d.onVent ? ok : (FC.passable(x, y) && G.vis[y * G.W + x] > 0);
        ctx.fillStyle = good ? 'rgba(110,224,122,0.35)' : 'rgba(240,87,74,0.45)';
        ctx.fillRect(x * T + 1, y * T + 1, T - 2, T - 2);
      }
      ctx.strokeStyle = ok ? '#6ee07a' : '#f0574a'; ctx.lineWidth = 2; ctx.strokeRect(bx * T, by * T, d.size * T, d.size * T);
      if (d.weapon) { ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.beginPath(); ctx.arc((bx + d.size / 2) * T, (by + d.size / 2) * T, d.weapon.range * T, 0, 7); ctx.stroke(); }
    }
  };
  ui.drawScreenOverlay = function (ctx) {
    if (ui.box) {
      const b = ui.box;
      ctx.fillStyle = 'rgba(125,255,138,0.12)'; ctx.strokeStyle = '#7dff8a'; ctx.lineWidth = 1.5;
      ctx.fillRect(Math.min(b.x0, b.x1), Math.min(b.y0, b.y1), Math.abs(b.x1 - b.x0), Math.abs(b.y1 - b.y0));
      ctx.strokeRect(Math.min(b.x0, b.x1), Math.min(b.y0, b.y1), Math.abs(b.x1 - b.x0), Math.abs(b.y1 - b.y0));
    }
    if (ui.mode) {
      const label = { amove: 'Attack: tap a target or the ground', move: 'Move: tap a destination', rally: 'Rally: tap a location', build: 'Place ' + (ui.mode.type ? B[ui.mode.type].name : '') }[ui.mode.t];
      if (label) {
        const vs = R.viewSize(); ctx.font = '600 13px "Barlow Semi Condensed", system-ui, sans-serif';
        const w = ctx.measureText(label + '   ✕ cancel').width + 24;
        ctx.fillStyle = 'rgba(8,14,24,0.8)'; ctx.fillRect(vs[0] / 2 - w / 2, 52, w, 26);
        ctx.fillStyle = '#ffd47a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label + '   (Esc / ✕ to cancel)', vs[0] / 2, 65); ctx.textAlign = 'left';
      }
    }
  };

  // ---------------- screens & campaigns ----------------
  const screens = ['scrTitle', 'scrCampaigns', 'scrMissions', 'scrBrief', 'scrCustom', 'scrSettings', 'scrHelp', 'scrPause', 'scrEnd'];
  let returnTo = 'scrTitle';
  function show(id) {
    for (const s of screens) { const n = document.getElementById(s); if (n) n.hidden = s !== id; }
    $('#screens').hidden = !id;
    const ingame = !$('#hud').hidden;
    $('#screens').classList.toggle('ingame', ingame);
    document.querySelector('.peaks').hidden = ingame;
    $('#ver').hidden = ingame;
  }
  FC.show = show;

  function allCampaigns() {
    const list = (FC.CAMPAIGNS || []).map(c => Object.assign({ builtin: true }, c));
    for (const c of custom.campaigns || []) list.push(Object.assign({ custom: true }, c));
    if ((custom.missions || []).length) list.push({ id: 'custom-singles', title: 'Custom Missions', desc: 'Single missions you imported. Each one can be played in any order.', missions: custom.missions, custom: true, freePlay: true });
    return list;
  }
  const done = (cid, mid) => !!(progress[cid] && progress[cid][mid] && progress[cid][mid].done);
  const unlocked = (c, i) => settings.unlockAll || c.freePlay || i === 0 || done(c.id, c.missions[i - 1].id);

  function renderCampaigns() {
    const box = $('#campList'); box.innerHTML = '';
    for (const c of allCampaigns()) {
      const n = c.missions.length, d = c.missions.filter(m => done(c.id, m.id)).length;
      const card = el('button', 'camp');
      card.type = 'button';
      card.innerHTML = `<div class="camp-art ${esc(c.theme || 'snow')}"></div><div class="camp-body"><div class="eyebrow">${c.builtin ? 'Campaign' : 'Imported'} · ${n} mission${n === 1 ? '' : 's'}</div><h3>${esc(c.title)}</h3><p>${esc(c.desc || '')}</p><div class="prog"><span style="width:${n ? d / n * 100 : 0}%"></span></div><div class="prog-l">${d} of ${n} complete</div></div>`;
      card.addEventListener('click', () => { ui.campaign = c; renderMissions(); show('scrMissions'); });
      box.appendChild(card);
    }
  }
  function renderMissions() {
    const c = ui.campaign; $('#mTitle').textContent = c.title; $('#mDesc').textContent = c.desc || '';
    const box = $('#missionList'); box.innerHTML = '';
    c.missions.forEach((m, i) => {
      const open = unlocked(c, i), fin = done(c.id, m.id);
      const b = el('button', 'mission' + (open ? '' : ' locked') + (fin ? ' fin' : '')); b.type = 'button';
      b.innerHTML = `<span class="num">${i + 1}</span><span class="mt"><b>${esc(m.title)}</b><small>${esc(m.subtitle || '')}</small></span><span class="st">${fin ? 'Complete' : open ? 'Ready' : 'Locked'}</span>`;
      if (open) b.addEventListener('click', () => openBrief(c, i));
      box.appendChild(b);
    });
  }
  function openBrief(c, i) {
    const m = c.missions[i]; ui.current = { c, i };
    $('#bEyebrow').textContent = `${c.title} · Mission ${i + 1} of ${c.missions.length}`;
    $('#bTitle').textContent = m.title; $('#bSub').textContent = m.subtitle || '';
    $('#bText').innerHTML = (m.briefing || []).map(p => `<p>${esc(p)}</p>`).join('');
    $('#bObj').innerHTML = (m.objectives || []).filter(o => !o.after && o.type !== 'protect').map(o => `<li>${o.optional ? '<span class="tag">Optional</span> ' : ''}${esc(o.text)}</li>`).join('') +
      (m.objectives || []).filter(o => o.type === 'protect').map(o => `<li class="warn">${esc(o.text)}</li>`).join('');
    const tech = m.player && m.player.newTech; $('#bNew').hidden = !tech; if (tech) $('#bNew').innerHTML = '<span class="eyebrow">New this mission</span> ' + tech.map(esc).join(' · ');
    $('#bDiff').value = settings.difficulty;
    show('scrBrief');
  }

  function startMission(c, i) {
    const m = c.missions[i]; ui.current = { c, i };
    show(null); $('#hud').hidden = false;
    ui.sel = []; selSetCache = new Set(); ui.groups = {}; ui.mode = null; ui.buildMenu = false; ui.marks = []; ui.lastAlert = null;
    cardSig = ''; selSig = null; objSig = ''; msgQueue.length = 0; clearTimeout(msgTimer); msgTimer = 0; $('#msg').hidden = true; $('#toasts').innerHTML = '';
    R.resize();
    try { FC.newGame(m, settings); }
    catch (err) { console.error(err); $('#hud').hidden = true; show('scrCustom'); toast('This mission could not load: ' + err.message, 'bad'); return; }
    R.buildTerrain();
    const vsz = R.viewSize();
    FC.G.cam.zoom = (settings.zoom || 1) * (vsz[1] < 500 ? 0.68 : vsz[0] < 700 ? 0.75 : 1);
    const st = (m.player && m.player.start) || [8, 8];
    FC.centerCam(st[0], st[1]);
    ui.running = true; ui.paused = false;
    $('#objPanel').classList.toggle('open', window.innerWidth > 700 && window.innerHeight > 520);
    renderObjectives();
  }
  FC.startMission = startMission;

  function openPause() { if (!ui.running) return; ui.paused = true; show('scrPause'); $('#pTitle').textContent = FC.G.mission.title; $('#pObj').innerHTML = $('#objList').innerHTML; }
  function closePause() { ui.paused = false; show(null); }

  FC.onGameOver = function (result, reason) {
    if (!ui.running) return;
    ui.running = false;
    const G = FC.G, cur = ui.current;
    if (result === 'victory' && cur) {
      progress[cur.c.id] = progress[cur.c.id] || {};
      const prev = progress[cur.c.id][G.mission.id];
      progress[cur.c.id][G.mission.id] = { done: true, diff: settings.difficulty, time: Math.min(prev && prev.time || 1e9, Math.floor(G.time)) };
      store.set('fc.progress.v1', progress);
    }
    $('#eTitle').textContent = result === 'victory' ? 'Victory' : 'Defeat';
    $('#scrEnd').className = 'screen end ' + result;
    $('#eReason').textContent = result === 'victory' ? (G.mission.victoryText || 'Mission accomplished.') : (reason || 'Mission failed.');
    const t = Math.floor(G.time);
    $('#eStats').innerHTML = [['Time', Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0')], ['Units trained', G.stats.trained], ['Structures built', G.stats.built], ['Resources gathered', G.stats.gathered], ['Enemies destroyed', G.stats.kills], ['Losses', G.stats.lost]].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
    const hasNext = cur && result === 'victory' && cur.i + 1 < cur.c.missions.length;
    $('#eNext').hidden = !hasNext;
    $('#eRetry').textContent = result === 'victory' ? 'Play again' : 'Retry';
    show('scrEnd');
  };

  // ---------------- custom missions ----------------
  function validateMission(m) {
    if (!m || typeof m !== 'object') return 'Mission is not an object';
    if (!m.id || !m.title) return 'Mission needs an "id" and a "title"';
    if (!m.map || !(m.map.w > 8) || !(m.map.h > 8)) return `Mission "${m.title}" needs map.w and map.h (at least 9)`;
    if (m.map.w > 128 || m.map.h > 128) return `Mission "${m.title}": map is too big (max 128×128)`;
    if (!m.player || !Array.isArray(m.player.start)) return `Mission "${m.title}" needs player.start: [x, y]`;
    if (!Array.isArray(m.objectives) || !m.objectives.length) return `Mission "${m.title}" needs at least one objective`;
    for (const g of (m.player.units || []).concat((m.enemy && m.enemy.units) || [], m.stranded || [])) if (!U[g.type]) return `Unknown unit type "${g.type}"`;
    for (const b of m.player.buildings || []) if (!B[b.type]) return `Unknown building type "${b.type}"`;
    return null;
  }
  function importText(text) {
    let data;
    try { data = JSON.parse(text); } catch (e) { return 'That is not valid JSON: ' + e.message; }
    if (data.campaign && Array.isArray(data.missions)) {
      for (const m of data.missions) { const err = validateMission(m); if (err) return err; }
      const c = Object.assign({}, data.campaign, { missions: data.missions });
      if (!c.id || !c.title) return 'Campaign needs an "id" and a "title"';
      custom.campaigns = (custom.campaigns || []).filter(x => x.id !== c.id).concat([c]);
      store.set('fc.custom.v1', custom); renderCustomList();
      return { ok: `Campaign "${c.title}" added with ${c.missions.length} missions.` };
    }
    const list = Array.isArray(data) ? data : [data];
    for (const m of list) { const err = validateMission(m); if (err) return err; }
    for (const m of list) custom.missions = (custom.missions || []).filter(x => x.id !== m.id).concat([m]);
    store.set('fc.custom.v1', custom); renderCustomList();
    return { ok: `${list.length} mission${list.length > 1 ? 's' : ''} added.` };
  }
  function renderCustomList() {
    const box = $('#customList'); box.innerHTML = '';
    const items = (custom.campaigns || []).map(c => ({ kind: 'campaign', id: c.id, title: c.title, sub: c.missions.length + ' missions', obj: c }))
      .concat((custom.missions || []).map(m => ({ kind: 'mission', id: m.id, title: m.title, sub: m.subtitle || 'Single mission', obj: m })));
    if (!items.length) { box.innerHTML = '<p class="muted">Nothing imported yet on this device.</p>'; return; }
    for (const it of items) {
      const row = el('div', 'crow', `<div><b>${esc(it.title)}</b><small>${esc(it.kind === 'campaign' ? 'Campaign · ' + it.sub : it.sub)}</small></div>`);
      const play = el('button', 'btn small', 'Play'); play.type = 'button';
      play.addEventListener('click', () => {
        if (it.kind === 'campaign') { ui.campaign = Object.assign({ custom: true }, it.obj); renderMissions(); show('scrMissions'); }
        else openBrief({ id: 'custom-singles', title: 'Custom Missions', missions: [it.obj], freePlay: true }, 0);
      });
      const copy = el('button', 'btn small ghost', 'Show JSON'); copy.type = 'button';
      copy.addEventListener('click', () => { $('#customJson').value = JSON.stringify(it.kind === 'campaign' ? { campaign: { id: it.obj.id, title: it.obj.title, desc: it.obj.desc }, missions: it.obj.missions } : it.obj, null, 1); });
      const del = el('button', 'btn small danger', 'Remove'); del.type = 'button';
      del.addEventListener('click', () => {
        if (del.dataset.confirm !== '1') { del.dataset.confirm = '1'; del.textContent = 'Tap again to remove'; setTimeout(() => { del.dataset.confirm = ''; del.textContent = 'Remove'; }, 3000); return; }
        if (it.kind === 'campaign') custom.campaigns = custom.campaigns.filter(c => c.id !== it.id); else custom.missions = custom.missions.filter(m => m.id !== it.id);
        store.set('fc.custom.v1', custom); renderCustomList();
      });
      const acts = el('div', 'acts'); acts.append(play, copy, del); row.appendChild(acts); box.appendChild(row);
    }
  }

  // ---------------- settings ----------------
  function renderSettings() {
    $('#sDiff').value = settings.difficulty; $('#sSpeed').value = String(settings.speed);
    $('#sSound').checked = settings.sound; $('#sEdge').checked = settings.edgeScroll; $('#sUnlock').checked = settings.unlockAll; $('#sFx').checked = settings.effects;
  }

  // ---------------- main loop ----------------
  let last = 0, hudT = 0, miniT = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (ts - last) / 1000 || 0); last = ts;
    const G = FC.G;
    if (!G) return;
    if (ui.running && !ui.paused) {
      let acc = Math.min(0.1, dt) * settings.speed;
      while (acc > 1e-4) { const st = Math.min(acc, 1 / 30); FC.update(st); acc -= st; }
      // camera keys + edge scroll
      const s = T * G.cam.zoom, sp = 900 * dt / s;
      if (keys.has('ArrowLeft')) G.cam.x -= sp; if (keys.has('ArrowRight')) G.cam.x += sp;
      if (keys.has('ArrowUp')) G.cam.y -= sp; if (keys.has('ArrowDown')) G.cam.y += sp;
      if (settings.edgeScroll && ui.mouseXY && document.hasFocus() && !pointers.size) {
        const [mx, my] = ui.mouseXY, vs = R.viewSize(), m = 14;
        if (mx < m) G.cam.x -= sp; if (mx > vs[0] - m) G.cam.x += sp;
        if (my < m) G.cam.y -= sp; if (my > vs[1] - m && my < vs[1] - ui.bottomH()) G.cam.y += sp;
      }
      if (keys.size || settings.edgeScroll) R.clampCam();
    }
    R.draw(ts / 1000);
    if ((miniT -= dt) <= 0) { miniT = 0.1; R.drawMinimap($('#minimap')); }
    if ((hudT -= dt) <= 0) { hudT = 0.2; if (!$('#hud').hidden) {
      const bh = ui.bottomH(); if (bh !== ui._bh) { ui._bh = bh; document.documentElement.style.setProperty('--bottom-h', bh + 'px'); } renderTop(); renderObjectives(); renderSel(); renderCard(); } }
  }

  // ---------------- boot ----------------
  function boot() {
    const cv = $('#view');
    R.init(cv);
    ui.touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    document.body.classList.toggle('touch', ui.touch);
    cv.addEventListener('pointerdown', onDown);
    cv.addEventListener('pointermove', onMove);
    cv.addEventListener('pointerup', onUp);
    cv.addEventListener('pointercancel', e => { pointers.delete(e.pointerId); gesture = null; ui.box = null; clearTimeout(longTimer); });
    cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') ui.mouseXY = null; });
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('wheel', onWheel, { passive: false });
    document.addEventListener('gesturestart', e => e.preventDefault());
    document.addEventListener('dblclick', e => { if (e.target === cv) e.preventDefault(); });
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', () => keys.clear());
    window.addEventListener('resize', () => { R.resize(); if (FC.G) R.clampCam(); });

    const mc = $('#minimap');
    let miniDrag = false;
    mc.addEventListener('pointerdown', e => { initAudio(); miniDrag = miniEvent(e, true); try { mc.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } e.preventDefault(); });
    mc.addEventListener('pointermove', e => { if (miniDrag) miniEvent(e, false); });
    mc.addEventListener('pointerup', () => { miniDrag = false; });
    mc.addEventListener('contextmenu', e => e.preventDefault());

    document.querySelectorAll('#tools [data-tool]').forEach(b => b.addEventListener('click', () => {
      initAudio();
      const t = b.dataset.tool;
      if (t === 'box') { ui.boxMode = !ui.boxMode; refreshTools(); if (ui.boxMode) toast('Drag on the map to select a group'); }
      if (t === 'army') selectArmy();
      if (t === 'idle') selectIdleWorker();
      if (t === 'base') goBase();
      if (t === 'cancel') { ui.mode = null; ui.buildMenu = false; setSel([]); }
      if (t === 'zin') { const vs = R.viewSize(); zoomAt(1.2, vs[0] / 2, vs[1] / 2); }
      if (t === 'zout') { const vs = R.viewSize(); zoomAt(1 / 1.2, vs[0] / 2, vs[1] / 2); }
    }));
    $('#btnPause').addEventListener('click', openPause);
    $('#btnObj').addEventListener('click', () => $('#objPanel').classList.toggle('open'));

    // menus
    const on = (id, fn) => { const n = document.getElementById(id); if (n) n.addEventListener('click', ev => { initAudio(); fn(ev); }); };
    on('goCampaign', () => { renderCampaigns(); show('scrCampaigns'); });
    on('goCustom', () => { renderCustomList(); show('scrCustom'); });
    on('goSettings', () => { returnTo = 'scrTitle'; renderSettings(); show('scrSettings'); });
    on('goHelp', () => { returnTo = 'scrTitle'; show('scrHelp'); });
    document.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => {
      const to = b.dataset.back === 'return' ? returnTo : b.dataset.back;
      if (to === 'scrCampaigns') renderCampaigns();
      if (to === 'scrMissions') renderMissions();
      show(to);
    }));
    on('bStart', () => { settings.difficulty = $('#bDiff').value; saveSettings(); startMission(ui.current.c, ui.current.i); });
    on('pResume', closePause);
    on('pRestart', () => { if (ui.current) startMission(ui.current.c, ui.current.i); });
    on('pSettings', () => { returnTo = 'scrPause'; renderSettings(); show('scrSettings'); });
    on('pHelp', () => { returnTo = 'scrPause'; show('scrHelp'); });
    on('pQuit', () => { ui.running = false; ui.paused = false; $('#hud').hidden = true; FC.G = null; if (ui.campaign || ui.current) { ui.campaign = ui.current.c; renderMissions(); show('scrMissions'); } else show('scrTitle'); });
    on('eNext', () => { const c = ui.current.c; openBrief(c, ui.current.i + 1); $('#hud').hidden = true; });
    on('eRetry', () => startMission(ui.current.c, ui.current.i));
    on('eList', () => { $('#hud').hidden = true; FC.G = null; ui.campaign = ui.current.c; renderMissions(); show('scrMissions'); });

    // settings inputs
    $('#sDiff').addEventListener('change', e => { settings.difficulty = e.target.value; saveSettings(); });
    $('#sSpeed').addEventListener('change', e => { settings.speed = parseFloat(e.target.value); saveSettings(); });
    $('#sSound').addEventListener('change', e => { settings.sound = e.target.checked; saveSettings(); if (settings.sound) initAudio(); });
    $('#sEdge').addEventListener('change', e => { settings.edgeScroll = e.target.checked; saveSettings(); });
    $('#sUnlock').addEventListener('change', e => { settings.unlockAll = e.target.checked; saveSettings(); });
    $('#sFx').addEventListener('change', e => { settings.effects = e.target.checked; saveSettings(); });
    on('sReset', ev => {
      const b = ev.currentTarget;
      if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = 'Tap again to erase progress'; setTimeout(() => { b.dataset.confirm = ''; b.textContent = 'Reset campaign progress'; }, 3000); return; }
      progress = {}; store.set('fc.progress.v1', progress); b.textContent = 'Progress erased'; b.dataset.confirm = '';
    });

    // custom missions
    on('cImport', () => {
      const res = importText($('#customJson').value.trim());
      const out = $('#cResult');
      if (typeof res === 'string') { out.textContent = res; out.className = 'result bad'; }
      else { out.textContent = res.ok; out.className = 'result good'; }
    });
    $('#cFile').addEventListener('change', e => {
      const f = e.target.files[0]; if (!f) return;
      const rd = new FileReader();
      rd.onload = () => { $('#customJson').value = rd.result; $('#cImport').click(); };
      rd.readAsText(f); e.target.value = '';
    });
    on('cTemplate', () => { $('#customJson').value = JSON.stringify(FC.MISSION_TEMPLATE, null, 1); $('#cResult').textContent = 'Template loaded. Edit it, then press Add.'; $('#cResult').className = 'result'; });
    on('cCopy', () => {
      const ta = $('#customJson');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ta.value).then(() => toastMenu('Copied'), () => { ta.select(); toastMenu('Press Copy on your keyboard'); });
      else { ta.select(); }
    });

    $('#ver').textContent = 'v' + FC.VERSION;
    show('scrTitle');
    requestAnimationFrame(frame);
  }
  function toastMenu(t) { const r = $('#cResult'); r.textContent = t; r.className = 'result good'; }

  if (window.claude && window.claude.hot && window.claude.hot.ready) window.claude.hot.ready(boot);
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window.FC);
