// Frontier Command — rendering: terrain, units, effects, fog, minimap, weather.
'use strict';
(function (FC) {
  const T = FC.TILE, C = FC.COLORS;
  const R = FC.R = {};
  let cv, ctx, dpr = 1, vw = 0, vh = 0;
  let terrainCv = null, fogCv = null, fogCtx = null, fogImg = null, miniBase = null, flakes = [];

  R.init = function (canvas) {
    cv = canvas; ctx = cv.getContext('2d');
    R.resize();
    for (let i = 0; i < 220; i++) flakes.push({ x: Math.random(), y: Math.random(), z: 0.3 + Math.random() * 0.9, p: Math.random() * 6 });
  };
  R.resize = function () {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const r = cv.getBoundingClientRect();
    vw = r.width; vh = r.height;
    cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr);
  };
  R.viewSize = () => [vw, vh];

  // ---------- camera ----------
  FC.centerCam = function (x, y) {
    const G = FC.G; const s = T * G.cam.zoom;
    G.cam.x = x - vw / s / 2; G.cam.y = y - (vh - (FC.ui ? FC.ui.bottomH() : 0)) / s / 2;
    R.clampCam();
  };
  R.clampCam = function () {
    const G = FC.G; if (!G) return;
    const s = T * G.cam.zoom, bottom = FC.ui ? FC.ui.bottomH() : 0;
    const mw = vw / s, mh = (vh - bottom) / s;
    G.cam.x = Math.max(-1, Math.min(G.W - mw + 1, G.cam.x));
    G.cam.y = Math.max(-2, Math.min(G.H - mh + 1, G.cam.y));
    if (mw > G.W + 2) G.cam.x = (G.W - mw) / 2;
    if (mh > G.H + 3) G.cam.y = (G.H - mh) / 2;
  };
  R.toWorld = (sx, sy) => { const G = FC.G, s = T * G.cam.zoom; return [G.cam.x + sx / s, G.cam.y + sy / s]; };
  R.toScreen = (wx, wy) => { const G = FC.G, s = T * G.cam.zoom; return [(wx - G.cam.x) * s, (wy - G.cam.y) * s]; };
  FC.onScreen = (x, y) => { const [sx, sy] = R.toScreen(x, y); return sx > 0 && sy > 0 && sx < vw && sy < vh - (FC.ui ? FC.ui.bottomH() : 0); };

  // ---------- terrain prerender ----------
  R.buildTerrain = function () {
    const G = FC.G, W = G.W, H = G.H;
    terrainCv = document.createElement('canvas');
    terrainCv.width = W * T; terrainCv.height = H * T;
    const g = terrainCv.getContext('2d');
    const noise = FC.noiseGen(FC.rng(((G.mission.map && G.mission.map.seed) || 3) + 101));
    const rand = FC.rng(((G.mission.map && G.mission.map.seed) || 3) + 202);
    // low-res color field, smoothed up
    const S = 4, lw = W * S, lh = H * S;
    const low = document.createElement('canvas'); low.width = lw; low.height = lh;
    const lg = low.getContext('2d'), img = lg.createImageData(lw, lh), d = img.data;
    const tAt = (x, y) => G.terr[Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))];
    for (let py = 0; py < lh; py++) for (let px = 0; px < lw; px++) {
      const tx = px / S, ty = py / S, t = tAt(Math.floor(tx), Math.floor(ty));
      const nn = noise(tx * 0.18, ty * 0.18), fine = noise(tx * 1.3 + 40, ty * 1.3);
      let r, gg, b;
      if (t === 1) { // ice
        const k = nn * 0.6 + fine * 0.4;
        r = 150 + k * 40; gg = 196 + k * 30; b = 222 + k * 22;
      } else if (t === 4) { // packed road
        const k = nn * 0.6 + fine * 0.4; r = 204 + k * 26; gg = 213 + k * 24; b = 226 + k * 18;
      } else {
        const k = nn * 0.7 + fine * 0.3;
        r = 214 + k * 34; gg = 224 + k * 28; b = 236 + k * 18;
      }
      const i = (py * lw + px) * 4; d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = 255;
    }
    lg.putImageData(img, 0, 0);
    g.imageSmoothingEnabled = true;
    g.drawImage(low, 0, 0, W * T, H * T);

    // drift streaks
    g.globalAlpha = 0.18; g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.lineCap = 'round';
    for (let i = 0; i < W * H * 0.05; i++) {
      const x = rand() * W * T, y = rand() * H * T, l = 20 + rand() * 60;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l * 0.5, y - 6, x + l, y + 2); g.stroke();
    }
    g.globalAlpha = 1;
    // ice cracks + gloss
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const t = G.terr[y * W + x];
      if (t === 1 && rand() < 0.35) {
        g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 1;
        let px = (x + rand()) * T, py = (y + rand()) * T; g.beginPath(); g.moveTo(px, py);
        for (let k = 0; k < 3; k++) { px += (rand() - 0.5) * 28; py += (rand() - 0.5) * 28; g.lineTo(px, py); }
        g.stroke();
        if (rand() < 0.4) { g.strokeStyle = 'rgba(70,110,140,0.25)'; g.beginPath(); g.moveTo(px, py); g.lineTo(px + (rand() - 0.5) * 30, py + (rand() - 0.5) * 30); g.stroke(); }
      }
      if (t === 0 && rand() < 0.05) { g.fillStyle = 'rgba(120,140,165,0.25)'; g.beginPath(); g.arc((x + rand()) * T, (y + rand()) * T, 1 + rand() * 2, 0, 7); g.fill(); }
    }
    // frost creep around enemy structures
    for (const e of G.ents) if (e.kind === 'bld' && e.owner === 1) {
      const cx = (e.x + e.size / 2) * T, cy = (e.y + e.size / 2) * T, rr = (e.size + 3.5) * T;
      const gr = g.createRadialGradient(cx, cy, rr * 0.2, cx, cy, rr);
      gr.addColorStop(0, 'rgba(110,60,150,0.55)'); gr.addColorStop(0.7, 'rgba(120,80,170,0.28)'); gr.addColorStop(1, 'rgba(120,80,170,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, rr, 0, 7); g.fill();
      g.strokeStyle = 'rgba(180,120,230,0.35)'; g.lineWidth = 2;
      for (let k = 0; k < 7; k++) {
        const a = rand() * 7; let px = cx, py = cy; g.beginPath(); g.moveTo(px, py);
        for (let s = 0; s < 5; s++) { px += Math.cos(a + (rand() - 0.5)) * rr * 0.18; py += Math.sin(a + (rand() - 0.5)) * rr * 0.18; g.lineTo(px, py); }
        g.stroke();
      }
    }
    // rocks: shadow, body, snow cap
    const rocks = [], trees = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const t = G.terr[y * W + x]; if (t === 2) rocks.push([x, y]); else if (t === 3) trees.push([x, y]); }
    g.fillStyle = 'rgba(40,55,80,0.35)';
    for (const [x, y] of rocks) { g.beginPath(); g.arc((x + 0.6) * T + 4, (y + 0.65) * T + 6, T * 0.78, 0, 7); g.fill(); }
    for (const [x, y] of rocks) {
      const k = noise(x * 0.5, y * 0.5);
      g.fillStyle = `rgb(${86 + k * 30},${98 + k * 30},${116 + k * 28})`;
      g.beginPath(); g.arc((x + 0.5) * T, (y + 0.5) * T, T * (0.72 + rand() * 0.12), 0, 7); g.fill();
    }
    for (const [x, y] of rocks) {
      g.fillStyle = 'rgba(62,74,94,0.6)';
      g.beginPath(); g.arc((x + 0.6) * T, (y + 0.68) * T, T * 0.36, 0, 7); g.fill();
    }
    for (const [x, y] of rocks) {
      const up = y > 0 && G.terr[(y - 1) * W + x] === 2;
      g.fillStyle = up ? 'rgba(232,240,250,0.75)' : '#eef4fb';
      g.beginPath(); g.ellipse((x + 0.42) * T, (y + 0.3) * T, T * 0.5, T * 0.34, -0.3, 0, 7); g.fill();
    }
    // trees sorted by y
    trees.sort((a, b) => a[1] - b[1]);
    for (const [x, y] of trees) {
      const cx = (x + 0.5 + (rand() - 0.5) * 0.3) * T, by = (y + 0.85) * T, h = T * (1.1 + rand() * 0.5), w = T * 0.55;
      g.fillStyle = 'rgba(40,55,80,0.3)'; g.beginPath(); g.ellipse(cx + 6, by + 2, w * 0.9, w * 0.4, 0, 0, 7); g.fill();
      g.fillStyle = '#4a3a30'; g.fillRect(cx - 2, by - 6, 4, 7);
      for (let k = 0; k < 3; k++) {
        const ty = by - 5 - k * h * 0.26, tw = w * (1 - k * 0.24);
        g.fillStyle = k % 2 ? '#2c4a46' : '#264240';
        g.beginPath(); g.moveTo(cx - tw, ty); g.lineTo(cx, ty - h * 0.42); g.lineTo(cx + tw, ty); g.closePath(); g.fill();
        g.fillStyle = '#f1f6fb';
        g.beginPath(); g.moveTo(cx - tw * 0.95, ty); g.lineTo(cx - tw * 0.3, ty - h * 0.12); g.lineTo(cx, ty - h * 0.42); g.lineTo(cx - tw * 0.1, ty - h * 0.1); g.closePath(); g.fill();
      }
    }
    // fog canvas
    fogCv = document.createElement('canvas'); fogCv.width = W; fogCv.height = H;
    fogCtx = fogCv.getContext('2d'); fogImg = fogCtx.createImageData(W, H);
    // minimap base
    miniBase = document.createElement('canvas'); miniBase.width = W * 2; miniBase.height = H * 2;
    const mg = miniBase.getContext('2d'); mg.imageSmoothingEnabled = true;
    mg.drawImage(terrainCv, 0, 0, W * 2, H * 2);
    R.updateFog();
  };

  R.updateFog = function () {
    const G = FC.G; if (!fogImg) return;
    const d = fogImg.data, v = G.vis;
    for (let i = 0; i < v.length; i++) {
      const k = i * 4; d[k] = 8; d[k + 1] = 14; d[k + 2] = 26;
      d[k + 3] = v[i] === 2 ? 0 : v[i] === 1 ? 140 : 255;
    }
    fogCtx.putImageData(fogImg, 0, 0);
  };
  FC.onVision = () => R.updateFog();

  // ---------- drawing helpers ----------
  const ownerCol = o => o === 0 ? C.player : o === 1 ? C.enemy : C.ally;
  const ownerDark = o => o === 0 ? C.playerDark : o === 1 ? C.enemyDark : C.allyDark;
  function circle(x, y, r, fill, stroke, lw) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1.5; ctx.stroke(); } }
  function rrect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

  function drawUnit(u, t) {
    const x = u.x * T, y = u.y * T, r = u.def.r * T, col = ownerCol(u.owner), dark = ownerDark(u.owner);
    const air = !!u.def.air;
    const hit = u.hitT > 0;
    ctx.save();
    if (air) {
      ctx.fillStyle = 'rgba(30,40,60,0.25)'; ctx.beginPath(); ctx.ellipse(x + 6, y + 14, r * 1.1, r * 0.6, 0, 0, 7); ctx.fill();
      ctx.translate(0, -16 + Math.sin(t * 2 + u.id) * 2);
    } else {
      ctx.fillStyle = 'rgba(30,40,60,0.28)'; ctx.beginPath(); ctx.ellipse(x + 2, y + 3, r * 1.05, r * 0.7, 0, 0, 7); ctx.fill();
    }
    ctx.translate(x, y);
    const a = u.face;
    const walk = u.moving ? Math.sin(u.anim * 14) : 0;
    switch (u.type) {
      case 'engineer': {
        ctx.rotate(a);
        circle(0, 0, r, dark); circle(0, 0, r - 2, '#d9c27a');
        ctx.fillStyle = col; ctx.fillRect(-r * 0.5, -r * 0.55, r * 0.9, r * 1.1);
        ctx.strokeStyle = '#444'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(r * 0.3, r * 0.3); ctx.lineTo(r * 1.3, r * 0.45); ctx.stroke();
        if (u.carry) { circle(-r * 0.7, 0, 4, u.carryType === 'f' ? C.flux : C.crystal, '#123', 1); }
        if (u.building > 0 || (u.order && u.order.t === 'gather' && u.order.phase === 'mine')) { if (Math.random() < 0.4) circle(r * 1.4, r * 0.45, 2, '#fff7c0'); }
        break;
      }
      case 'trooper': case 'grenadier': {
        ctx.rotate(a);
        const big = u.type === 'grenadier';
        ctx.fillStyle = dark; ctx.fillRect(-r * 0.5 + walk * 2, -r * 0.9, r * 0.6, r * 0.4); ctx.fillRect(-r * 0.5 - walk * 2, r * 0.5, r * 0.6, r * 0.4);
        circle(0, 0, r, dark); circle(0, 0, r - 2, big ? '#8a7a66' : '#a9b4c2');
        ctx.fillStyle = col; ctx.fillRect(-r * 0.6, -r * 0.7, r * 0.5, r * 1.4);
        circle(r * 0.1, 0, r * 0.42, big ? '#5c5045' : '#6b7889', col, 1.5);
        ctx.fillStyle = '#2a2f36'; ctx.fillRect(r * 0.2, big ? -3 : -2, r * (big ? 1.4 : 1.5), big ? 6 : 4);
        if (u.cool > u.def.weapon.cd - 0.08) circle(r * 1.8, 0, big ? 5 : 3.5, '#ffe9a8');
        break;
      }
      case 'medic': {
        ctx.rotate(a);
        circle(0, 0, r, dark); circle(0, 0, r - 2, '#e9eef3');
        ctx.fillStyle = col; ctx.fillRect(-2, -r * 0.6, 4, r * 1.2); ctx.fillRect(-r * 0.6, -2, r * 1.2, 4);
        if (u.healing > 0) { u.healing -= 0.016; circle(0, 0, r + 4, null, 'rgba(140,255,170,0.7)', 2); }
        break;
      }
      case 'rover': {
        ctx.rotate(a);
        ctx.fillStyle = '#2b2f36'; ctx.fillRect(-r, -r * 0.9, r * 0.6, r * 0.35); ctx.fillRect(-r, r * 0.55, r * 0.6, r * 0.35); ctx.fillRect(r * 0.35, -r * 0.9, r * 0.5, r * 0.35); ctx.fillRect(r * 0.35, r * 0.55, r * 0.5, r * 0.35);
        ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(r * 1.15, 0); ctx.lineTo(-r * 0.9, -r * 0.65); ctx.lineTo(-r * 0.9, r * 0.65); ctx.closePath(); ctx.fill();
        ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(r * 0.95, 0); ctx.lineTo(-r * 0.7, -r * 0.48); ctx.lineTo(-r * 0.7, r * 0.48); ctx.closePath(); ctx.fill();
        circle(-r * 0.1, 0, r * 0.25, '#334');
        break;
      }
      case 'strider': {
        ctx.save(); ctx.rotate(u.moving ? Math.atan2(Math.sin(a), Math.cos(a)) : a);
        ctx.strokeStyle = '#3b3f46'; ctx.lineWidth = 4;
        for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r * 0.6 * walk * s, s * r * 1.05); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-r * 0.6 * walk * s, s * r * 1.05 * -1); ctx.stroke(); }
        ctx.restore(); ctx.rotate(a);
        rrect(-r * 0.8, -r * 0.7, r * 1.5, r * 1.4, 6); ctx.fillStyle = dark; ctx.fill();
        rrect(-r * 0.65, -r * 0.55, r * 1.2, r * 1.1, 5); ctx.fillStyle = '#8b939c'; ctx.fill();
        ctx.fillStyle = col; ctx.fillRect(-r * 0.6, -r * 0.2, r * 0.5, r * 0.4);
        const recoil = u.cool > u.def.weapon.cd - 0.2 ? -4 : 0;
        ctx.fillStyle = '#2a2f36'; ctx.fillRect(r * 0.2 + recoil, -3.5, r * 1.5, 7);
        circle(r * 0.1, 0, r * 0.38, '#5d656f', col, 2);
        break;
      }
      case 'gunship': {
        ctx.rotate(a);
        ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(r * 1.2, 0); ctx.lineTo(-r * 0.4, -r * 1.1); ctx.lineTo(-r * 0.9, -r * 0.3); ctx.lineTo(-r * 1.2, 0); ctx.lineTo(-r * 0.9, r * 0.3); ctx.lineTo(-r * 0.4, r * 1.1); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#9aa3ad'; ctx.beginPath(); ctx.moveTo(r * 1.0, 0); ctx.lineTo(-r * 0.4, -r * 0.9); ctx.lineTo(-r * 0.7, 0); ctx.lineTo(-r * 0.4, r * 0.9); ctx.closePath(); ctx.fill();
        ctx.fillStyle = col; ctx.fillRect(-r * 0.5, -r * 0.15, r * 1.1, r * 0.3);
        circle(r * 0.55, 0, r * 0.2, '#bfe6ff');
        circle(-r * 0.9, 0, 4 + Math.random() * 2, 'rgba(120,200,255,0.8)');
        break;
      }
      case 'crawler': {
        ctx.rotate(a);
        ctx.fillStyle = '#2b2f36'; ctx.fillRect(-r * 1.2, -r * 0.95, r * 2.4, r * 0.35); ctx.fillRect(-r * 1.2, r * 0.6, r * 2.4, r * 0.35);
        rrect(-r * 1.1, -r * 0.7, r * 2.2, r * 1.4, 6); ctx.fillStyle = dark; ctx.fill();
        rrect(-r * 0.95, -r * 0.55, r * 1.3, r * 1.1, 4); ctx.fillStyle = '#9aa3ad'; ctx.fill();
        rrect(r * 0.45, -r * 0.5, r * 0.55, r * 1.0, 4); ctx.fillStyle = col; ctx.fill();
        ctx.fillStyle = '#5d656f'; for (let k = 0; k < 3; k++) ctx.fillRect(-r * 0.85 + k * r * 0.4, -r * 0.45, r * 0.3, r * 0.9);
        if (u.halted && Math.sin(t * 8) > 0) circle(0, -r * 1.2, 4, '#ff5a4a');
        break;
      }
      case 'skitter': {
        ctx.rotate(a);
        ctx.strokeStyle = dark; ctx.lineWidth = 2;
        for (let k = -1; k <= 1; k++) for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(k * r * 0.4, 0); ctx.lineTo(k * r * 0.5 + walk * 3 * s, s * r * 1.3); ctx.stroke(); }
        ctx.fillStyle = dark; ctx.beginPath(); ctx.ellipse(0, 0, r * 1.1, r * 0.7, 0, 0, 7); ctx.fill();
        ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(-r * 0.1, 0, r * 0.85, r * 0.5, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#e8d9ff'; ctx.beginPath(); ctx.moveTo(r * 0.8, -r * 0.3); ctx.lineTo(r * 1.6, -r * 0.45); ctx.lineTo(r * 0.9, 0); ctx.lineTo(r * 1.6, r * 0.45); ctx.lineTo(r * 0.8, r * 0.3); ctx.fill();
        break;
      }
      case 'spitter': {
        ctx.rotate(a);
        ctx.fillStyle = dark; ctx.beginPath(); ctx.ellipse(-r * 0.2, 0, r * 1.15, r * 0.85, 0, 0, 7); ctx.fill();
        ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(-r * 0.3, 0, r * 0.9, r * 0.65, 0, 0, 7); ctx.fill();
        circle(-r * 0.55, 0, r * 0.45 + Math.sin(t * 4 + u.id) * 1.5, '#9effc4');
        circle(r * 0.7, 0, r * 0.32, dark);
        break;
      }
      case 'brute': {
        ctx.rotate(a);
        ctx.fillStyle = dark; ctx.beginPath(); ctx.ellipse(0, 0, r * 1.05, r * 0.95, 0, 0, 7); ctx.fill();
        ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(-r * 0.1, 0, r * 0.85, r * 0.75, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#d6e9ff';
        for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(-r * 0.6 + k * r * 0.35, -r * 0.55); ctx.lineTo(-r * 0.45 + k * r * 0.35, -r * 1.05); ctx.lineTo(-r * 0.3 + k * r * 0.35, -r * 0.5); ctx.fill(); }
        ctx.fillStyle = '#efe6ff'; ctx.beginPath(); ctx.ellipse(r * 0.8, -r * 0.45, r * 0.35, r * 0.15, 0.5 + walk * 0.2, 0, 7); ctx.fill(); ctx.beginPath(); ctx.ellipse(r * 0.8, r * 0.45, r * 0.35, r * 0.15, -0.5 - walk * 0.2, 0, 7); ctx.fill();
        break;
      }
      case 'gloomwing': {
        ctx.rotate(a);
        const flap = Math.sin(t * 10 + u.id) * 0.35;
        ctx.fillStyle = dark;
        for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(-r * 0.4, s * r * (1.4 + flap), -r * 0.9, s * r * (1.6 + flap)); ctx.lineTo(-r * 0.3, s * r * 0.3); ctx.closePath(); ctx.fill(); }
        ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(0, 0, r * 0.9, r * 0.35, 0, 0, 7); ctx.fill();
        circle(r * 0.6, 0, r * 0.18, '#e8fff2');
        break;
      }
      default: circle(0, 0, r, col, dark, 2);
    }
    if (hit) { ctx.globalCompositeOperation = 'lighter'; circle(0, 0, r, 'rgba(255,255,255,0.25)'); }
    ctx.restore();
  }

  function drawBuilding(b, t) {
    const x = b.x * T, y = b.y * T, s = b.size * T, col = ownerCol(b.owner), dark = ownerDark(b.owner);
    const cx = x + s / 2, cy = y + s / 2;
    ctx.save();
    if (b.owner === 1) {
      const pulse = Math.sin(t * 2 + b.id) * 0.04 + 1;
      ctx.fillStyle = 'rgba(30,20,50,0.3)'; ctx.beginPath(); ctx.ellipse(cx + 5, cy + 7, s * 0.48, s * 0.38, 0, 0, 7); ctx.fill();
      ctx.translate(cx, cy); ctx.scale(pulse, pulse);
      if (b.type === 'hive' || b.type === 'matriarch') {
        const big = b.type === 'matriarch';
        ctx.fillStyle = dark; ctx.beginPath();
        for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2, rr = s * (0.46 + (k % 2) * 0.05); ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.9); }
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(0, 0, s * 0.36, s * 0.32, 0, 0, 7); ctx.fill();
        ctx.fillStyle = big ? '#ffe2ff' : '#d9b8ff';
        for (let k = 0; k < (big ? 6 : 4); k++) { const a = k / (big ? 6 : 4) * Math.PI * 2 + t * 0.2; circle(Math.cos(a) * s * 0.2, Math.sin(a) * s * 0.18, s * 0.06, null); ctx.fill(); }
        circle(0, 0, s * 0.12 + Math.sin(t * 3) * 2, big ? '#7dffe0' : '#9effc4');
        if (big) { ctx.strokeStyle = '#e6d8ff'; ctx.lineWidth = 3; for (let k = 0; k < 6; k++) { const a = k / 6 * 7 + 0.3; ctx.beginPath(); ctx.moveTo(Math.cos(a) * s * 0.36, Math.sin(a) * s * 0.32); ctx.lineTo(Math.cos(a) * s * 0.58, Math.sin(a) * s * 0.52); ctx.stroke(); } }
      } else if (b.type === 'spine') {
        ctx.fillStyle = dark; ctx.beginPath(); ctx.ellipse(0, 0, s * 0.42, s * 0.36, 0, 0, 7); ctx.fill();
        ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(0, 0, s * 0.3, s * 0.26, 0, 0, 7); ctx.fill();
        ctx.rotate(b.face || 0); ctx.fillStyle = '#efe6ff';
        ctx.beginPath(); ctx.moveTo(s * 0.55, 0); ctx.lineTo(0, -s * 0.12); ctx.lineTo(0, s * 0.12); ctx.fill();
      } else if (b.type === 'spore') {
        ctx.fillStyle = dark; ctx.beginPath(); ctx.ellipse(0, 0, s * 0.36, s * 0.36, 0, 0, 7); ctx.fill();
        circle(0, -s * 0.05, s * 0.26, col); circle(0, -s * 0.1, s * 0.13, '#9effc4');
      }
      ctx.restore();
      return;
    }
    // Coalition / neutral
    const alpha = b.done ? 1 : 0.55 + b.prog * 0.4;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(30,40,60,0.3)'; rrect(x + 6, y + 8, s - 4, s - 4, 8); ctx.fill();
    rrect(x + 2, y + 2, s - 4, s - 4, 7); ctx.fillStyle = '#5b6470'; ctx.fill();
    rrect(x + 5, y + 4, s - 10, s - 10, 6); ctx.fillStyle = '#9aa4b0'; ctx.fill();
    ctx.fillStyle = '#e8eff7'; ctx.fillRect(x + 7, y + 5, s - 14, 5); // snow on roof
    switch (b.type) {
      case 'hub':
        circle(cx, cy, s * 0.26, '#6c7682', col, 4);
        circle(cx, cy, s * 0.12, '#cfe8ff');
        ctx.fillStyle = col; ctx.fillRect(x + 8, y + s - 16, s - 16, 5);
        break;
      case 'habitat':
        rrect(x + 9, y + 12, s - 18, s - 22, 4); ctx.fillStyle = '#c7cfd8'; ctx.fill();
        ctx.fillStyle = '#ffd98a'; for (let k = 0; k < 3; k++) ctx.fillRect(x + 12 + k * 13, y + s * 0.5, 7, 5);
        ctx.fillStyle = col; ctx.fillRect(x + 6, y + s - 12, s - 12, 3);
        break;
      case 'extractor':
        circle(cx, cy, s * 0.3, '#4b545f', col, 3);
        circle(cx, cy, s * 0.15, b.done ? C.flux : '#555');
        break;
      case 'barracks':
        ctx.fillStyle = '#727c88'; ctx.fillRect(x + 10, y + 16, s - 20, s - 30);
        ctx.fillStyle = col; ctx.fillRect(x + 10, y + s - 20, s - 20, 6);
        ctx.fillStyle = '#2d333b'; ctx.fillRect(cx - 9, y + s - 26, 18, 10);
        break;
      case 'turret':
        circle(cx, cy, s * 0.3, '#4b545f', col, 3);
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(b.face || -Math.PI / 2);
        ctx.fillStyle = '#2a2f36'; ctx.fillRect(0, -4, s * 0.48, 3); ctx.fillRect(0, 1, s * 0.48, 3);
        ctx.restore();
        circle(cx, cy, s * 0.12, col);
        break;
      case 'armory':
        ctx.fillStyle = '#6c7682'; ctx.fillRect(x + 10, y + 14, s - 20, s - 26);
        ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(cx, y + 16); ctx.lineTo(cx + 10, cy + 6); ctx.lineTo(cx - 10, cy + 6); ctx.fill();
        break;
      case 'factory':
        ctx.fillStyle = '#6c7682'; ctx.fillRect(x + 10, y + 14, s * 0.45, s - 28);
        circle(x + s * 0.72, y + s * 0.38, s * 0.13, '#4b545f', '#2d333b', 3);
        ctx.fillStyle = col; ctx.fillRect(x + 10, y + s - 20, s - 20, 6);
        if (b.queue.length) { ctx.fillStyle = 'rgba(200,220,240,0.6)'; circle(x + s * 0.72 + Math.sin(t * 3) * 3, y + s * 0.2 - (t * 20 % 12), 5, 'rgba(220,230,240,0.5)'); }
        break;
      case 'airfield':
        ctx.fillStyle = '#4b545f'; ctx.fillRect(x + 10, y + 14, s - 20, s - 26);
        ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.setLineDash([8, 6]); ctx.beginPath(); ctx.moveTo(x + 14, cy + 4); ctx.lineTo(x + s - 14, cy + 4); ctx.stroke(); ctx.setLineDash([]);
        circle(x + s - 18, y + 18, 5, Math.sin(t * 5) > 0 ? '#ff7a6a' : '#5a2a2a');
        break;
    }
    if (!b.done) {
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(255,214,120,0.85)'; ctx.lineWidth = 2; ctx.setLineDash([5, 5]); ctx.lineDashOffset = -t * 20;
      rrect(x + 2, y + 2, s - 4, s - 4, 7); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(20,24,30,0.7)'; ctx.fillRect(x + 6, y + s - 9, s - 12, 5);
      ctx.fillStyle = '#ffd47a'; ctx.fillRect(x + 6, y + s - 9, (s - 12) * b.prog, 5);
    }
    if (b.hitT > 0) { ctx.globalAlpha = 0.25; rrect(x + 2, y + 2, s - 4, s - 4, 7); ctx.fillStyle = '#fff'; ctx.fill(); }
    ctx.restore();
  }

  function drawRes(r, t) {
    if (r.type === 'crystal') {
      const x = (r.x + 0.5) * T, y = (r.y + 0.5) * T, k = Math.max(0.45, r.amount / r.max);
      ctx.fillStyle = 'rgba(30,60,90,0.3)'; ctx.beginPath(); ctx.ellipse(x + 3, y + 8, 14, 7, 0, 0, 7); ctx.fill();
      const shards = [[-7, 4, 9, -0.3], [0, 0, 15, 0.05], [7, 5, 10, 0.35], [-2, 7, 7, -0.1]];
      for (const [dx, dy, h, a] of shards) {
        ctx.save(); ctx.translate(x + dx, y + dy); ctx.rotate(a + (r.var - 0.5) * 0.4); const hh = h * k + 3;
        ctx.fillStyle = '#2d7fa8'; ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(0, -hh); ctx.lineTo(4, 0); ctx.lineTo(0, 3); ctx.closePath(); ctx.fill();
        ctx.fillStyle = C.crystal; ctx.beginPath(); ctx.moveTo(-3.5, 0); ctx.lineTo(0, -hh); ctx.lineTo(0.5, 2); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      if (Math.sin(t * 1.7 + r.var * 30) > 0.97) circle(x - 2, y - 8, 2, '#fff');
    } else {
      const x = (r.x + 1) * T, y = (r.y + 1) * T;
      if (!r.ext) {
        ctx.fillStyle = '#56606c'; ctx.beginPath(); ctx.ellipse(x, y, T * 0.95, T * 0.8, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#2c3a33'; ctx.beginPath(); ctx.ellipse(x, y, T * 0.55, T * 0.42, 0, 0, 7); ctx.fill();
        circle(x, y, T * 0.25, 'rgba(142,240,167,' + (0.5 + Math.sin(t * 3) * 0.2) + ')');
      }
      // steam
      if (r.amount > 0) for (let k = 0; k < 3; k++) {
        const p = ((t * 0.5 + k / 3 + r.var) % 1);
        ctx.fillStyle = `rgba(220,255,230,${0.35 * (1 - p)})`; circle(x + Math.sin(p * 6 + k) * 6, y - p * 38 - (r.ext ? 18 : 0), 6 + p * 10, null); ctx.fill();
      }
    }
  }

  function drawFx(f) {
    const p = Math.max(0, f.life / f.max);
    if (f.life < 0) return;
    const x0 = f.x0 * T, y0 = f.y0 * T, x1 = (f.x1 || 0) * T, y1 = (f.y1 || 0) * T;
    switch (f.t) {
      case 'bullet': case 'laser':
        ctx.strokeStyle = f.t === 'laser' ? `rgba(120,210,255,${1 - p})` : `rgba(255,230,140,${1 - p})`; ctx.lineWidth = f.t === 'laser' ? 2.5 : 1.5;
        ctx.beginPath(); ctx.moveTo(x0 + (x1 - x0) * p * 0.5, y0 + (y1 - y0) * p * 0.5); ctx.lineTo(x1, y1); ctx.stroke();
        circle(x1, y1, 2.5, `rgba(255,255,220,${1 - p})`);
        break;
      case 'flame': {
        for (let k = 0; k < 5; k++) { const q = k / 5; circle(x0 + (x1 - x0) * q, y0 + (y1 - y0) * q, 3 + q * 7 * (1 - p), `rgba(255,${140 + k * 20},60,${(1 - p) * 0.7})`); }
        break;
      }
      case 'shell': case 'grenade': case 'acid': case 'spine': {
        const hx = x0 + (x1 - x0) * p, hy = y0 + (y1 - y0) * p - Math.sin(p * Math.PI) * (f.t === 'spine' ? 6 : 26);
        const col = f.t === 'acid' ? '#9effc4' : f.t === 'spine' ? '#efe6ff' : '#ffd47a';
        circle(hx, hy, f.t === 'shell' ? 4 : 3.5, col);
        if (p > 0.85) circle(x1, y1, (f.splash || 0.4) * T * (p - 0.6) * 2, f.t === 'acid' ? 'rgba(158,255,196,0.35)' : 'rgba(255,170,80,0.45)');
        break;
      }
      case 'claw':
        ctx.strokeStyle = `rgba(255,255,255,${1 - p})`; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x1, y1, 7, -1 + p, 0.6 + p); ctx.stroke();
        break;
      case 'spark':
        circle(x0, y0 - p * 10, 2, `rgba(255,240,170,${1 - p})`);
        if (x1) circle(x1, y1, 3, `rgba(255,240,170,${1 - p})`);
        break;
      case 'boom':
        circle(x0, y0, (f.r || 0.6) * T * (0.4 + p), `rgba(255,${200 - p * 120},${90 - p * 60},${(1 - p) * 0.8})`);
        circle(x0, y0, (f.r || 0.6) * T * (0.2 + p * 0.5), `rgba(255,255,220,${(1 - p) * 0.7})`);
        break;
      case 'splat':
        circle(x0, y0, (f.r || 0.5) * T * (0.5 + p), f.owner === 1 ? `rgba(181,92,242,${(1 - p) * 0.6})` : `rgba(200,60,60,${(1 - p) * 0.6})`);
        break;
      case 'heal':
        ctx.fillStyle = `rgba(140,255,170,${1 - p})`; ctx.fillRect(x0 - 1.5, y0 - 10 - p * 14, 3, 8); ctx.fillRect(x0 - 4, y0 - 7 - p * 14, 8, 3);
        break;
    }
  }

  function bar(x, y, w, frac, col) {
    ctx.fillStyle = 'rgba(10,14,20,0.75)'; ctx.fillRect(x - 1, y - 1, w + 2, 6);
    ctx.fillStyle = col || (frac > 0.6 ? '#6ee07a' : frac > 0.3 ? '#f0c64a' : '#f0574a'); ctx.fillRect(x, y, w * Math.max(0, frac), 4);
  }

  // ---------- main draw ----------
  R.draw = function (time) {
    const G = FC.G; if (!G || !terrainCv) return;
    const z = G.cam.zoom, s = T * z;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0b1220'; ctx.fillRect(0, 0, vw, vh);
    ctx.imageSmoothingEnabled = true;
    // terrain
    const sx = G.cam.x * T, sy = G.cam.y * T, sw = vw / z, sh = vh / z;
    ctx.drawImage(terrainCv, sx, sy, sw, sh, 0, 0, vw, vh);
    ctx.setTransform(dpr * z, 0, 0, dpr * z, -sx * z * dpr, -sy * z * dpr);
    const minX = G.cam.x - 2, minY = G.cam.y - 2, maxX = G.cam.x + vw / s + 2, maxY = G.cam.y + vh / s + 2;
    const inView = (x, y) => x > minX && x < maxX && y > minY && y < maxY;
    // decals
    for (const d of G.decals) {
      if (!inView(d.x, d.y) || G.vis[Math.floor(d.y) * G.W + Math.floor(d.x)] === 0) continue;
      const col = d.t === 'scorch' ? 'rgba(40,40,45,0.35)' : d.t === 'ichor' ? 'rgba(130,70,180,0.35)' : 'rgba(150,40,40,0.35)';
      circle(d.x * T, d.y * T, d.r * T, col);
    }
    // objective markers
    for (const o of G.objectives) {
      if (o.type !== 'reach' || o.done || !o.shown) continue;
      const pulse = (time * 0.8) % 1;
      circle(o.x * T, o.y * T, (o.r || 3) * T, 'rgba(110,224,122,0.12)', 'rgba(110,224,122,0.8)', 2);
      circle(o.x * T, o.y * T, (o.r || 3) * T * pulse, null, `rgba(110,224,122,${1 - pulse})`, 2);
    }
    // escort path
    for (const u of G.ents) if (u.script && !u.dead && !u.script.done) {
      ctx.strokeStyle = 'rgba(242,165,65,0.45)'; ctx.lineWidth = 3; ctx.setLineDash([10, 10]); ctx.lineDashOffset = -time * 30;
      ctx.beginPath(); ctx.moveTo(u.x * T, u.y * T);
      for (let i = u.script.wi; i < u.script.wps.length; i++) ctx.lineTo(u.script.wps[i][0] * T, u.script.wps[i][1] * T);
      ctx.stroke(); ctx.setLineDash([]);
    }
    const sel = FC.ui ? FC.ui.selSet() : new Set();
    // selection rings (ground)
    for (const e of G.ents) {
      if (!sel.has(e.id) || e.dead) continue;
      const x = FC.cx(e), y = FC.cy(e);
      if (!inView(x, y)) continue;
      const col = e.owner === 0 ? '#7dff8a' : e.owner === 1 ? '#ff6a5a' : '#ffe27a';
      ctx.strokeStyle = col; ctx.lineWidth = 2;
      if (e.kind === 'unit') { ctx.beginPath(); ctx.ellipse(x * T, y * T + (e.def.air ? 14 : 2), e.def.r * T + 4, (e.def.r * T + 4) * 0.75, 0, 0, 7); ctx.stroke(); }
      else { ctx.beginPath(); ctx.ellipse(x * T, y * T + 4, e.size * T * 0.6, e.size * T * 0.5, 0, 0, 7); ctx.stroke(); }
    }
    // resources & buildings & ground units sorted by y
    const list = [];
    for (const e of G.ents) {
      if (e.dead) continue;
      const x = FC.cx(e), y = FC.cy(e);
      if (!inView(x, y)) continue;
      if (e.kind === 'unit') {
        if (e.owner === 1 && !FC.visible(e)) continue;
        if (e.owner === 2 && G.vis[Math.floor(e.y) * G.W + Math.floor(e.x)] === 0) continue;
        if (e.def.air) continue;
      } else if (e.kind === 'bld' && e.owner === 1 && !e.seen) continue;
      else if (e.kind === 'res' && G.vis[Math.floor(y) * G.W + Math.floor(x)] === 0) continue;
      list.push(e);
    }
    list.sort((a, b) => (a.kind === 'unit' ? a.y : a.y + a.size) - (b.kind === 'unit' ? b.y : b.y + b.size));
    for (const e of list) {
      if (e.kind === 'unit') drawUnit(e, time);
      else if (e.kind === 'bld') drawBuilding(e, time);
      else drawRes(e, time);
    }
    // air units
    for (const e of G.ents) {
      if (e.dead || e.kind !== 'unit' || !e.def.air) continue;
      if (!inView(e.x, e.y) || (e.owner === 1 && !FC.visible(e))) continue;
      drawUnit(e, time);
    }
    for (const f of G.fx) if (inView(f.x0, f.y0)) drawFx(f);
    // health bars
    for (const e of G.ents) {
      if (e.dead || e.kind === 'res') continue;
      const x = FC.cx(e), y = FC.cy(e);
      if (!inView(x, y)) continue;
      const show = sel.has(e.id) || (e.hp < e.maxHp && (e.owner === 0 || FC.visible(e))) || (e.kind === 'bld' && !e.done);
      if (!show || (e.owner === 1 && !FC.visible(e))) continue;
      if (e.kind === 'unit') { const w = Math.max(20, e.def.r * T * 2); bar(x * T - w / 2, y * T - e.def.r * T - (e.def.air ? 26 : 10), w, e.hp / e.maxHp); }
      else { const w = e.size * T * 0.7; bar(x * T - w / 2, e.y * T - 6, w, e.hp / e.maxHp); }
    }
    // rally + ghost
    if (FC.ui) FC.ui.drawWorldOverlay(ctx, T, time);
    // fog
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(fogCv, 0, 0, G.W, G.H, 0, 0, G.W * T, G.H * T);
    // map edge
    ctx.strokeStyle = 'rgba(10,18,32,0.9)'; ctx.lineWidth = 6; ctx.strokeRect(-3, -3, G.W * T + 6, G.H * T + 6);
    // screen-space weather
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const amt = (G.weather.snow || 0) * (FC.settings && FC.settings.effects === false ? 0.3 : 1);
    if (amt > 0) {
      const n = Math.floor(flakes.length * Math.min(1, amt));
      const wind = 0.04 + (G.weather.whiteout || 0) * 0.12;
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      for (let i = 0; i < n; i++) {
        const f = flakes[i];
        const fx = ((f.x + time * wind * f.z + Math.sin(time + f.p) * 0.01 - G.cam.x * T * z / vw * f.z * 0.3) % 1 + 1) % 1;
        const fy = ((f.y + time * 0.06 * f.z - G.cam.y * T * z / vh * f.z * 0.3) % 1 + 1) % 1;
        ctx.globalAlpha = 0.35 + f.z * 0.5;
        ctx.fillRect(fx * vw, fy * vh, f.z * 2.6, f.z * 2.6);
      }
      ctx.globalAlpha = 1;
    }
    if (G.weather.whiteout) {
      const k = G.weather.whiteout * (0.8 + Math.sin(time * 0.3) * 0.2);
      const gr = ctx.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.25, vw / 2, vh / 2, Math.max(vw, vh) * 0.75);
      gr.addColorStop(0, `rgba(235,242,250,${0.08 * k})`); gr.addColorStop(1, `rgba(235,242,250,${0.6 * k})`);
      ctx.fillStyle = gr; ctx.fillRect(0, 0, vw, vh);
    }
    if (FC.ui) FC.ui.drawScreenOverlay(ctx);
  };


  // ---------- icons (reuse the in-game drawing code) ----------
  const iconCache = {};
  R.icon = function (kind, type) {
    const key = kind + ':' + type;
    if (iconCache[key]) return iconCache[key];
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const saved = ctx; ctx = c.getContext('2d');
    try {
      if (kind === 'u') {
        const def = FC.UNITS[type]; if (!def) return '';
        const enemy = !def.cost;
        const k = Math.min(2.4, 21 / (def.r * T));
        ctx.setTransform(k, 0, 0, k, 32 - 32 * k, 32 - 32 * k + (def.air ? 12 : 0));
        drawUnit({ type, def, owner: enemy ? 1 : 0, x: 1, y: 1, face: -Math.PI / 2, anim: 0, cool: 0, hitT: 0, moving: false, carry: 0, id: 1 }, 0);
      } else if (kind === 'b') {
        const def = FC.BUILDINGS[type]; if (!def) return '';
        const k = 58 / (def.size * T);
        ctx.setTransform(k, 0, 0, k, 3, 2);
        drawBuilding({ type, def, owner: def.cost ? 0 : 1, x: 0, y: 0, size: def.size, done: true, prog: 1, queue: [], face: -Math.PI / 2, id: 1, hitT: 0 }, 0);
      }
    } finally { ctx = saved; }
    return (iconCache[key] = c.toDataURL());
  };

  // ---------- minimap ----------
  R.drawMinimap = function (mc) {
    const G = FC.G; if (!G || !miniBase) return;
    const g = mc.getContext('2d'), w = mc.width, h = mc.height;
    const sc = Math.min(w / G.W, h / G.H), ox = (w - G.W * sc) / 2, oy = (h - G.H * sc) / 2;
    g.fillStyle = '#060a12'; g.fillRect(0, 0, w, h);
    g.imageSmoothingEnabled = true;
    g.drawImage(miniBase, ox, oy, G.W * sc, G.H * sc);
    g.drawImage(fogCv, 0, 0, G.W, G.H, ox, oy, G.W * sc, G.H * sc);
    for (const e of G.ents) {
      if (e.dead) continue;
      let col;
      if (e.kind === 'res') { if (G.vis[Math.floor(FC.cy(e)) * G.W + Math.floor(FC.cx(e))] === 0) continue; col = e.type === 'vent' ? C.flux : C.crystal; }
      else if (e.owner === 0) col = C.player;
      else if (e.owner === 1) { if (e.kind === 'bld' ? !e.seen : !FC.visible(e)) continue; col = '#ff4f6a'; }
      else { if (G.vis[Math.floor(e.y) * G.W + Math.floor(e.x)] === 0) continue; col = C.ally; }
      g.fillStyle = col;
      if (e.kind === 'unit') { const r = Math.max(1.6, sc * 0.9); g.fillRect(ox + e.x * sc - r / 2, oy + e.y * sc - r / 2, r, r); }
      else g.fillRect(ox + e.x * sc, oy + e.y * sc, Math.max(2, e.size * sc), Math.max(2, e.size * sc));
    }
    for (const o of G.objectives) if (o.type === 'reach' && o.shown && !o.done) { g.strokeStyle = '#6ee07a'; g.lineWidth = 1.5; g.beginPath(); g.arc(ox + o.x * sc, oy + o.y * sc, Math.max(3, (o.r || 3) * sc), 0, 7); g.stroke(); }
    const now = performance.now() / 1000;
    G.pings = G.pings.filter(p => now - p.t < 4);
    for (const p of G.pings) { const k = ((now - p.t) % 1); g.strokeStyle = p.col || '#ff5a4a'; g.lineWidth = 2; g.beginPath(); g.arc(ox + p.x * sc, oy + p.y * sc, 3 + k * 12, 0, 7); g.stroke(); }
    // camera rect
    const s = T * G.cam.zoom, bottom = FC.ui ? FC.ui.bottomH() : 0;
    g.strokeStyle = '#fff'; g.lineWidth = 1.2;
    g.strokeRect(ox + G.cam.x * sc, oy + G.cam.y * sc, vw / s * sc, (vh - bottom) / s * sc);
    R.mini = { sc, ox, oy };
  };
  R.miniToWorld = (mx, my) => { const m = R.mini; return m ? [(mx - m.ox) / m.sc, (my - m.oy) / m.sc] : [0, 0]; };
})(window.FC);
