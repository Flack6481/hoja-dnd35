// Tablero: cámara (mover y zoom), mapa ajustable, cuadrícula, tokens, flecha de movimiento y regla.
import { esc, initials } from './ui.js';

export const CELL = 70; // px de mundo por casilla de 5 ft
// Distancia 3.5: las diagonales alternan 5 y 10 ft.
export const feet = (a, b) => { const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y), d = Math.min(dx, dy), s = Math.max(dx, dy) - d; return 5 * (s + d + Math.floor(d / 2)) };
const SVGNS = 'http://www.w3.org/2000/svg';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createBoard(el, ctx) {
  el.innerHTML = `<div class="w w-map"><img class="map" alt="" draggable="false"></div><canvas class="grid" aria-hidden="true"></canvas><canvas class="fog" aria-hidden="true"></canvas><div class="w w-tok"></div><svg class="ov" aria-hidden="true"></svg><div class="adj-hint" hidden></div>`;
  const FC = el.querySelector('.fog'), fg = FC.getContext('2d');
  const WM = el.querySelector('.w-map'), WT = el.querySelector('.w-tok'), MAP = el.querySelector('.map'), GC = el.querySelector('.grid'), OV = el.querySelector('.ov'), HINT = el.querySelector('.adj-hint');
  const g = GC.getContext('2d');
  const S = {
    cam: { x: -CELL * 2, y: -CELL * 2, z: 1 }, scene: null, tool: 'select', fogMode: { t: 'r', k: 'rect' }, fog: null, adjust: false, calib: false,
    toks: new Map(), sel: null, imgW: 0, imgH: 0, w: 0, h: 0
  };
  let raf = 0, gridDirty = true, fogDirty = true;

  /* ---------- cámara ---------- */
  const toWorld = (sx, sy) => ({ x: sx / S.cam.z + S.cam.x, y: sy / S.cam.z + S.cam.y });
  const toScreen = (wx, wy) => ({ x: (wx - S.cam.x) * S.cam.z, y: (wy - S.cam.y) * S.cam.z });
  const local = e => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } };
  function applyCam() {
    const t = `translate(${-S.cam.x * S.cam.z}px,${-S.cam.y * S.cam.z}px) scale(${S.cam.z})`;
    WM.style.transform = t; WT.style.transform = t;
    gridDirty = fogDirty = true; schedule(); drawOverlay();
    ctx.onCam && ctx.onCam(S.cam);
  }
  function zoomAt(sx, sy, f) {
    if (ctx.locked && ctx.locked()) return;
    const p = toWorld(sx, sy);
    S.cam.z = clamp(S.cam.z * f, .08, 6);
    S.cam.x = p.x - sx / S.cam.z; S.cam.y = p.y - sy / S.cam.z;
    applyCam();
  }
  function fit(r) {
    if (!S.w) return;
    const z = clamp(Math.min(S.w / (r.w + CELL), S.h / (r.h + CELL)), .08, 2);
    S.cam = { z, x: r.x + r.w / 2 - S.w / 2 / z, y: r.y + r.h / 2 - S.h / 2 / z };
    applyCam();
  }
  const fitMap = () => {
    const m = S.scene && S.scene.map;
    if (m && S.imgW) fit({ x: m.x, y: m.y, w: S.imgW * m.s, h: S.imgH * m.s });
    else fit({ x: -CELL * 5, y: -CELL * 4, w: CELL * 10, h: CELL * 8 });
  };

  /* ---------- cuadrícula (en pantalla, siempre nítida) ---------- */
  function resize() {
    const r = el.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
    S.w = r.width; S.h = r.height;
    GC.width = Math.round(r.width * d); GC.height = Math.round(r.height * d);
    GC.style.width = r.width + 'px'; GC.style.height = r.height + 'px';
    g.setTransform(d, 0, 0, d, 0, 0);
    FC.width = GC.width; FC.height = GC.height; FC.style.width = GC.style.width; FC.style.height = GC.style.height;
    fg.setTransform(d, 0, 0, d, 0, 0); fogDirty = true;
    OV.setAttribute('viewBox', `0 0 ${r.width} ${r.height}`);
    gridDirty = true; schedule(); drawOverlay();
  }
  function schedule() { if (!raf) raf = requestAnimationFrame(frame) }
  function frame() {
    raf = 0;
    if (fogDirty) { fogDirty = false; drawFog() }
    if (!gridDirty) return; gridDirty = false;
    g.clearRect(0, 0, S.w, S.h);
    const gr = (S.scene && S.scene.grid) || {};
    const op = gr.op ?? .35, lw = gr.w ?? 1, col = gr.c || '#000000';
    const step = CELL * S.cam.z;
    if (op <= 0 || step < 7) return;
    g.globalAlpha = op * (step < 16 ? (step - 7) / 9 : 1);
    g.strokeStyle = col; g.lineWidth = lw;
    const off = lw % 2 ? .5 : 0;
    g.beginPath();
    const x0 = Math.floor(S.cam.x / CELL), y0 = Math.floor(S.cam.y / CELL);
    for (let k = x0; ; k++) { const x = Math.round((k * CELL - S.cam.x) * S.cam.z) + off; if (x > S.w + 1) break; g.moveTo(x, 0); g.lineTo(x, S.h) }
    for (let k = y0; ; k++) { const y = Math.round((k * CELL - S.cam.y) * S.cam.z) + off; if (y > S.h + 1) break; g.moveTo(0, y); g.lineTo(S.w, y) }
    g.stroke(); g.globalAlpha = 1;
  }

  /* ---------- niebla (el DM tapa y destapa zonas) ---------- */
  const fogOps = () => { const F = S.fog; if (!F || !F.ops) return []; return Object.keys(F.ops).sort().map(k => F.ops[k]).filter(Boolean) };
  function fogPath(c, op) {
    c.beginPath();
    if (op.r) { const A = toScreen(op.r[0], op.r[1]); c.rect(A.x, A.y, op.r[2] * S.cam.z, op.r[3] * S.cam.z) }
    else if (op.p) { for (let i = 0; i < op.p.length; i += 2) { const A = toScreen(op.p[i], op.p[i + 1]); i ? c.lineTo(A.x, A.y) : c.moveTo(A.x, A.y) } c.closePath() }
  }
  function drawFog() {
    fg.clearRect(0, 0, S.w, S.h);
    const F = S.fog; FC.classList.toggle('dmv', !!ctx.isDM());
    if (F && F.on && ctx.mod('fog')) {
      fg.save(); fg.fillStyle = '#07050b';
      fg.globalCompositeOperation = 'source-over'; fg.fillRect(0, 0, S.w, S.h);
      for (const op of fogOps()) { fg.globalCompositeOperation = op.t === 'r' ? 'destination-out' : 'source-over'; fogPath(fg, op); fg.fill() }
      fg.restore();
    }
    drawVision();
  }

  /* ---------- visión (módulo premium): cada jugador ve solo alrededor de sus tokens ---------- */
  // ctx.vision() → { r: pies por defecto, sh: visión compartida del grupo } o null si está apagada.
  // Cada token puede tener su propio radio en pies (t.vr): antorcha, darkvision, etc.
  let VC = null, vDirty = false;
  const vis = () => (ctx.vision && ctx.vision()) || null;
  function visCircles() {
    const v = vis(); if (!v) return [];
    const me = ctx.uid && ctx.uid(), out = [];
    S.toks.forEach(o => {
      const t = o.d; if (!t.owner || t.ghost) return;
      if (!ctx.isDM() && !v.sh && t.owner !== me) return;
      const h = (t.size || 1) * CELL / 2, ft = t.vr != null && t.vr !== '' ? +t.vr : v.r;
      out.push({ x: t.x * CELL + h, y: t.y * CELL + h, R: h + Math.max(0, ft) / 5 * CELL, ft, own: t.owner === me });
    });
    return out;
  }
  function drawVision() {
    const v = vis(); if (!v) return;
    const cs = visCircles();
    if (ctx.isDM()) {
      // El DM ve todo y solo un contorno de lo que ve cada jugador.
      fg.save(); fg.setLineDash([6, 5]); fg.lineWidth = 2; fg.strokeStyle = '#ffe08a';
      for (const c of cs) { const A = toScreen(c.x, c.y); fg.beginPath(); fg.arc(A.x, A.y, c.R * S.cam.z, 0, Math.PI * 2); fg.stroke() }
      fg.restore(); return;
    }
    if (!VC) VC = document.createElement('canvas');
    if (VC.width !== FC.width || VC.height !== FC.height) { VC.width = FC.width; VC.height = FC.height }
    const vc = VC.getContext('2d'), d = FC.width / (S.w || 1);
    vc.setTransform(d, 0, 0, d, 0, 0); vc.globalCompositeOperation = 'source-over';
    vc.clearRect(0, 0, S.w, S.h); vc.fillStyle = 'rgba(7,5,11,.96)'; vc.fillRect(0, 0, S.w, S.h);
    vc.globalCompositeOperation = 'destination-out';
    for (const c of cs) {
      const A = toScreen(c.x, c.y), R = c.R * S.cam.z, g = vc.createRadialGradient(A.x, A.y, 0, A.x, A.y, R);
      g.addColorStop(0, '#000'); g.addColorStop(Math.max(0, 1 - Math.min(.35, 22 / Math.max(R, 1))), '#000'); g.addColorStop(1, 'rgba(0,0,0,0)');
      vc.fillStyle = g; vc.beginPath(); vc.arc(A.x, A.y, R, 0, Math.PI * 2); vc.fill();
    }
    fg.save(); fg.setTransform(1, 0, 0, 1, 0, 0); fg.drawImage(VC, 0, 0); fg.restore();
  }
  function seen(x, y) {
    const v = vis(); if (!v || ctx.isDM()) return true;
    return visCircles().some(c => Math.hypot(x - c.x, y - c.y) <= c.R);
  }
  // Algo cambió (un token se movió, cambió el radio o la escena): redibujar y re-esconder tokens.
  function visionChanged() { if (vDirty) return; vDirty = true; Promise.resolve().then(() => { vDirty = false; fogDirty = true; schedule(); refreshFogged() }) }
  function inOp(op, x, y) {
    if (op.r) return x >= op.r[0] && x <= op.r[0] + op.r[2] && y >= op.r[1] && y <= op.r[1] + op.r[3];
    let c = false; const p = op.p || [];
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (((p[i + 1] > y) !== (p[j + 1] > y)) && x < (p[j] - p[i]) * (y - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c;
    return c;
  }
  function covered(x, y) { const F = S.fog; if (!F || !F.on || !ctx.mod('fog')) return false; let cv = true; for (const op of fogOps()) if (inOp(op, x, y)) cv = op.t !== 'r'; return cv }
  function setFog(F) { S.fog = F || null; fogDirty = true; schedule(); refreshFogged() }
  function refreshFogged() { S.toks.forEach(o => fogTok(o)) }
  function fogTok(o) { const t = o.d, c = (t.size || 1) * CELL / 2, x = t.x * CELL + c, y = t.y * CELL + c; o.el.classList.toggle('fogged', !ctx.isDM() && !t.owner && (covered(x, y) || !seen(x, y))) }

  /* ---------- mapa ---------- */
  function placeMap() {
    const m = (S.scene && S.scene.map) || { x: 0, y: 0, s: 1 };
    MAP.style.transform = `translate(${m.x}px,${m.y}px) scale(${m.s})`;
  }
  async function setScene(sc, imgUrl) {
    const first = !S.scene;
    const prevImg = S.scene && S.scene.img && S.scene.img.h;
    const changed = !first && (sc && sc.id) !== S.sid; // otra escena: se encuadra de nuevo
    S.sid = sc && sc.id;
    S.scene = sc || {};
    placeMap(); gridDirty = true; schedule();
    const h = S.scene.img && S.scene.img.h;
    const keep = first && ctx.hasCam && ctx.hasCam();
    if (h !== prevImg || first || changed) {
      if (!h) { MAP.removeAttribute('src'); MAP.hidden = true; S.imgW = S.imgH = 0; if ((first || changed) && !keep) fitMap(); ctx.onMapLoaded && ctx.onMapLoaded(); return }
      if (h === prevImg && !first) { if (changed) fitMap(); return }
      MAP.classList.remove('in');
      const url = await imgUrl(h).catch(() => '');
      if (!url || (S.scene.img && S.scene.img.h) !== h) return;
      MAP.hidden = false;
      MAP.src = url;
      try { await MAP.decode() } catch (e) { }
      if ((S.scene.img && S.scene.img.h) !== h) return;
      S.imgW = MAP.naturalWidth; S.imgH = MAP.naturalHeight;
      MAP.style.width = S.imgW + 'px'; MAP.style.height = S.imgH + 'px';
      requestAnimationFrame(() => MAP.classList.add('in'));
      if ((first || changed || !prevImg) && !keep) fitMap();
      ctx.onMapLoaded && ctx.onMapLoaded();
    }
  }
  const mapState = () => ({ ...((S.scene && S.scene.map) || { x: 0, y: 0, s: 1 }) });
  function setMapLocal(m) { S.scene = { ...(S.scene || {}), map: m }; placeMap() }

  /* ---------- tokens ---------- */
  function hpHTML(t) {
    const v = ctx.hpView ? ctx.hpView(t) : 'none', hp = t.hp;
    if (v === 'none' || !hp || !(hp.m > 0)) return '';
    const r = Math.max(0, Math.min(1, (hp.c ?? hp.m) / hp.m)), col = r > .5 ? '#5fd38d' : r > .25 ? '#f0b85a' : '#ff6b6b';
    return `<div class="hp${v === 'num' ? ' n' : ''}"><i style="width:${r * 100}%;background:${col}"></i>${v === 'num' ? `<b>${hp.c ?? hp.m}/${hp.m}${hp.t ? ` +${hp.t}` : ''}</b>` : ''}</div>`;
  }
  function tokHTML(t) {
    const c = t.color || '#c9a0ff';
    return `<div class="tk-in" style="--c:${esc(c)}">${t.imgUrl ? `<img src="${esc(t.imgUrl)}" alt="" draggable="false">` : `<span>${esc(initials(t.name))}</span>`}</div><div class="tk-n">${esc(t.name || '')}</div>${hpHTML(t)}`;
  }
  function posTok(o, anim) {
    const t = o.d, sz = (t.size || 1) * CELL;
    o.el.style.width = o.el.style.height = sz + 'px';
    o.el.classList.toggle('anim', !!anim);
    o.el.style.transform = `translate(${t.x * CELL}px,${t.y * CELL}px)`;
  }
  function upsertTok(id, t) {
    let o = S.toks.get(id);
    if (!o) {
      const e = document.createElement('div');
      e.className = 'tok'; e.dataset.id = id;
      WT.appendChild(e);
      o = { el: e, d: t, key: '' };
      S.toks.set(id, o);
      e.classList.add('pop');
      setTimeout(() => e.classList.remove('pop'), 400);
    }
    const moved = o.d.x !== t.x || o.d.y !== t.y;
    if (vis() && (o.d.owner || t.owner) && (moved || o.d.vr !== t.vr || o.d.size !== t.size || !o.placed)) visionChanged();
    o.d = t;
    const key = [t.name, t.color, t.imgUrl, JSON.stringify(t.hp || 0), ctx.hpView ? ctx.hpView(t) : ''].join('|');
    if (key !== o.key) { o.el.innerHTML = tokHTML(t); o.key = key }
    o.el.classList.toggle('mine', !!ctx.canMove(t));
    o.el.classList.toggle('ghost', !!t.ghost);
    o.el.classList.toggle('hid', !!t.hid);
    const op = t.op == null ? 1 : t.op / 100;
    o.el.style.opacity = ctx.isDM() ? Math.max(.35, op) : op;
    fogTok(o);
    o.el.classList.toggle('sel', S.sel === id);
    if (!(drag && drag.id === id)) posTok(o, moved && o.placed);
    o.placed = true;
  }
  function removeTok(id) {
    const o = S.toks.get(id); if (!o) return;
    o.el.classList.add('out'); setTimeout(() => o.el.remove(), 250);
    S.toks.delete(id); if (o.d.owner && vis()) visionChanged(); if (S.sel === id) select(null);
  }
  function select(id) {
    S.sel = id;
    S.toks.forEach((o, k) => o.el.classList.toggle('sel', k === id));
    ctx.onSelect && ctx.onSelect(id, id && S.toks.get(id) ? S.toks.get(id).d : null);
  }
  const tokScreen = id => { const o = S.toks.get(id); if (!o) return null; const t = o.d, c = (t.size || 1) * CELL / 2; return toScreen(t.x * CELL + c, t.y * CELL + c) };

  /* ---------- capa de flechas y regla (en pantalla) ---------- */
  let meas = null, drag = null, measT = 0, remote = {};
  function line(a, b, cls, label) {
    const A = toScreen(a.x, a.y), B = toScreen(b.x, b.y);
    const ang = Math.atan2(B.y - A.y, B.x - A.x), L = Math.hypot(B.x - A.x, B.y - A.y);
    let s = `<g class="${cls}"><line x1="${A.x}" y1="${A.y}" x2="${B.x}" y2="${B.y}"/><circle cx="${A.x}" cy="${A.y}" r="4"/>`;
    if (L > 14) { const h = 13, a1 = ang + 2.6, a2 = ang - 2.6; s += `<path d="M${B.x} ${B.y}L${B.x + h * Math.cos(a1)} ${B.y + h * Math.sin(a1)}L${B.x + h * Math.cos(a2)} ${B.y + h * Math.sin(a2)}Z"/>` }
    if (label) {
      const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2 - 16;
      const w = label.length * 8.4 + 16;
      s += `<rect x="${mx - w / 2}" y="${my - 13}" width="${w}" height="24" rx="12"/><text x="${mx}" y="${my}">${esc(label)}</text>`;
    }
    return s + '</g>';
  }
  const cellCenter = c => ({ x: (c.x + .5) * CELL, y: (c.y + .5) * CELL });
  const cellOf = w => ({ x: Math.floor(w.x / CELL), y: Math.floor(w.y / CELL) });
  function drawOverlay() {
    let s = '';
    if (meas) {
      const a = meas.free ? meas.a : cellCenter(cellOf(meas.a)), b = meas.free ? meas.b : cellCenter(cellOf(meas.b));
      const ca = cellOf(meas.a), cb = cellOf(meas.b);
      const ft = meas.free ? Math.round(Math.hypot(b.x - a.x, b.y - a.y) / CELL * 5) : feet(ca, cb);
      s += line(a, b, 'ruler', ft + ' ft');
    }
    if (drag && drag.moved && drag.tgt && ctx.mod('arrow')) {
      const sz = (drag.t.size || 1) * CELL / 2;
      const a = { x: drag.t.x * CELL + sz, y: drag.t.y * CELL + sz }, b = { x: drag.tgt.x * CELL + sz, y: drag.tgt.y * CELL + sz };
      const ft = feet(drag.t, drag.tgt);
      s += `<rect class="ghost" x="${toScreen(drag.tgt.x * CELL, 0).x}" y="${toScreen(0, drag.tgt.y * CELL).y}" width="${sz * 2 * S.cam.z}" height="${sz * 2 * S.cam.z}" rx="${sz * S.cam.z}"/>`;
      if (ft) s += line(a, b, 'move', ft + ' ft');
    }
    if (ctx.mod('ruler')) for (const k in (remote.m || {})) { // reglas de los demás
      const r = remote.m[k]; if (!r || !r.a) continue;
      const ca = cellOf(r.a), cb = cellOf(r.b);
      const a = r.free ? r.a : cellCenter(ca), b = r.free ? r.b : cellCenter(cb);
      s += line(a, b, 'ruler other', (r.free ? Math.round(Math.hypot(b.x - a.x, b.y - a.y) / CELL * 5) : feet(ca, cb)) + ' ft');
    }
    if (ctx.mod('arrow')) for (const k in (remote.d || {})) { // flechas de los demás, en vivo
      const r = remote.d[k], o = r && S.toks.get(r.t);
      if (!o || (drag && drag.id === r.t)) continue;
      const sz = (o.d.size || 1) * CELL / 2, ft = feet(o.d, r);
      if (!ft) continue;
      s += `<rect class="ghost" x="${toScreen(r.x * CELL, 0).x}" y="${toScreen(0, r.y * CELL).y}" width="${sz * 2 * S.cam.z}" height="${sz * 2 * S.cam.z}" rx="${sz * S.cam.z}"/>`;
      s += line({ x: o.d.x * CELL + sz, y: o.d.y * CELL + sz }, { x: r.x * CELL + sz, y: r.y * CELL + sz }, 'move other', ft + ' ft');
    }
    if (fogDraft) {
      const d = fogDraft;
      if (d.k === 'rect') { const r = fogRect(d); const A = toScreen(r[0], r[1]); s += `<rect class="fogd ${d.t}" x="${A.x}" y="${A.y}" width="${r[2] * S.cam.z}" height="${r[3] * S.cam.z}"/>` }
      else s += `<polygon class="fogd ${d.t}" points="${d.pts.map(p => { const A = toScreen(p.x, p.y); return A.x + ',' + A.y }).join(' ')}"/>`;
    }
    if (calibBox) {
      const A = toScreen(calibBox.a.x, calibBox.a.y), B = toScreen(calibBox.b.x, calibBox.b.y);
      s += `<rect class="calib" x="${Math.min(A.x, B.x)}" y="${Math.min(A.y, B.y)}" width="${Math.abs(B.x - A.x)}" height="${Math.abs(B.y - A.y)}"/>`;
    }
    OV.innerHTML = s;
  }

  /* ---------- punteros: mover tokens, medir, desplazar y zoom ---------- */
  const ptrs = new Map();
  let pan = null, pinch = null, mapDrag = null, calibBox = null, down = null, fogDraft = null;
  const fogRect = d => { let x0 = Math.min(d.a.x, d.b.x), y0 = Math.min(d.a.y, d.b.y), x1 = Math.max(d.a.x, d.b.x), y1 = Math.max(d.a.y, d.b.y); if (!d.free) { x0 = Math.floor(x0 / CELL) * CELL; y0 = Math.floor(y0 / CELL) * CELL; x1 = Math.ceil(x1 / CELL) * CELL; y1 = Math.ceil(y1 / CELL) * CELL } return [x0, y0, x1 - x0, y1 - y0].map(Math.round) };
  el.addEventListener('contextmenu', e => e.preventDefault());
  el.addEventListener('pointerdown', e => {
    el.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, local(e));
    if (ptrs.size === 2) { // dos dedos: zoom y desplazar, se cancela lo demás
      cancelDrag(); meas = null; mapDrag = null; calibBox = null; fogDraft = null; pan = null; drawOverlay(); ctx.onMeasure && ctx.onMeasure(null);
      if (ctx.locked && ctx.locked()) return;
      const [p, q] = [...ptrs.values()];
      pinch = { d: Math.hypot(p.x - q.x, p.y - q.y), c: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 } };
      return;
    }
    if (ptrs.size > 2) return;
    const p = local(e), w = toWorld(p.x, p.y);
    down = { p, t: performance.now() };
    const lk = ctx.locked && ctx.locked();
    if (e.button === 1 || e.button === 2 || spaceDown) { if (!lk) { pan = { p, cam: { ...S.cam } }; el.classList.add('panning') } return }
    if (S.tool === 'fog' && ctx.isDM()) { fogDraft = { t: S.fogMode.t, k: S.fogMode.k, a: w, b: w, pts: [w], free: e.shiftKey }; drawOverlay(); return }
    if (S.tool === 'ping') { ctx.onPing && ctx.onPing(w); return }
    if (S.calib) { calibBox = { a: w, b: w }; drawOverlay(); return }
    if (S.adjust) { mapDrag = { w, m: mapState() }; return }
    if (S.tool === 'measure' && ctx.mod('ruler')) { clearTimeout(measT); meas = { a: w, b: w, free: e.shiftKey }; drawOverlay(); ctx.onMeasure && ctx.onMeasure(meas); return }
    const te = e.target.closest && e.target.closest('.tok');
    if (te) {
      const id = te.dataset.id, o = S.toks.get(id);
      if (o && ctx.canMove(o.d)) {
        const c = (o.d.size || 1) * CELL / 2;
        drag = { id, t: { ...o.d }, off: { x: w.x - (o.d.x * CELL + c), y: w.y - (o.d.y * CELL + c) }, moved: false, tgt: { x: o.d.x, y: o.d.y } };
        o.el.classList.add('drag'); o.el.classList.remove('anim');
        return;
      }
      if (o) { select(id); return }
    }
    if (!lk) pan = { p, cam: { ...S.cam } };
  });
  el.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) { hover(e); return }
    ptrs.set(e.pointerId, local(e));
    if (pinch && ptrs.size === 2) {
      const [p, q] = [...ptrs.values()];
      const d = Math.hypot(p.x - q.x, p.y - q.y), c = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
      const wc = toWorld(pinch.c.x, pinch.c.y);
      S.cam.z = clamp(S.cam.z * d / (pinch.d || 1), .08, 6);
      S.cam.x = wc.x - c.x / S.cam.z; S.cam.y = wc.y - c.y / S.cam.z;
      pinch = { d, c }; applyCam(); return;
    }
    const p = local(e), w = toWorld(p.x, p.y);
    if (pan) { S.cam.x = pan.cam.x - (p.x - pan.p.x) / S.cam.z; S.cam.y = pan.cam.y - (p.y - pan.p.y) / S.cam.z; applyCam(); return }
    if (calibBox) { calibBox.b = w; drawOverlay(); return }
    if (fogDraft) { fogDraft.b = w; fogDraft.free = e.shiftKey; const l = fogDraft.pts[fogDraft.pts.length - 1]; if (Math.hypot(w.x - l.x, w.y - l.y) > 6 / S.cam.z) fogDraft.pts.push(w); drawOverlay(); return }
    if (mapDrag) { const m = { ...mapDrag.m, x: mapDrag.m.x + w.x - mapDrag.w.x, y: mapDrag.m.y + w.y - mapDrag.w.y }; setMapLocal(m); return }
    if (meas) { meas.b = w; meas.free = e.shiftKey; drawOverlay(); ctx.onMeasure && ctx.onMeasure(meas); return }
    if (drag) {
      const o = S.toks.get(drag.id); if (!o) return;
      if (!drag.moved && Math.hypot(p.x - down.p.x, p.y - down.p.y) < 5) return;
      drag.moved = true;
      const sz = (drag.t.size || 1) * CELL;
      const cx = w.x - drag.off.x, cy = w.y - drag.off.y;
      o.el.style.transform = `translate(${cx - sz / 2}px,${cy - sz / 2}px)`;
      drag.tgt = { x: Math.round((cx - sz / 2) / CELL), y: Math.round((cy - sz / 2) / CELL) };
      drawOverlay(); ctx.onDragMove && ctx.onDragMove(drag);
    }
  });
  const end = e => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (pinch) { if (ptrs.size < 2) pinch = null; if (ptrs.size === 1) { const [p] = [...ptrs.values()]; pan = { p, cam: { ...S.cam } } } return }
    const p = local(e);
    const tap = down && Math.hypot(p.x - down.p.x, p.y - down.p.y) < 6 && performance.now() - down.t < 500;
    if (pan) { pan = null; el.classList.remove('panning'); if (tap && S.tool === 'select') select(null); ctx.saveCam && ctx.saveCam(S.cam); return }
    if (calibBox) { const b = calibBox; calibBox = null; drawOverlay(); calibrate(b); return }
    if (fogDraft) {
      const d = fogDraft; fogDraft = null; drawOverlay();
      if (d.k === 'rect') { const r = fogRect(d); if (r[2] > 4 && r[3] > 4) ctx.addFog({ t: d.t, r }) }
      else if (d.pts.length > 2) ctx.addFog({ t: d.t, p: d.pts.flatMap(q => [Math.round(q.x), Math.round(q.y)]) });
      return;
    }
    if (mapDrag) { mapDrag = null; ctx.saveMap(mapState()); return }
    if (meas) { measT = setTimeout(() => { meas = null; drawOverlay(); ctx.onMeasure && ctx.onMeasure(null) }, 1800); return }
    if (drag) {
      const d = drag, o = S.toks.get(d.id); drag = null;
      if (o) {
        o.el.classList.remove('drag');
        if (d.moved && (d.tgt.x !== d.t.x || d.tgt.y !== d.t.y)) {
          o.d = { ...o.d, x: d.tgt.x, y: d.tgt.y }; posTok(o, true);
          ctx.saveToken(d.id, { x: d.tgt.x, y: d.tgt.y });
        } else { posTok(o, true); if (!d.moved) select(d.id) }
      }
      drawOverlay(); ctx.onDragMove && ctx.onDragMove(null);
    }
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', e => { if (drag) cancelDrag(); end(e) });
  function cancelDrag() { if (!drag) return; const o = S.toks.get(drag.id); if (o) { o.el.classList.remove('drag'); posTok(o, true) } drag = null; drawOverlay(); ctx.onDragMove && ctx.onDragMove(null) }
  function hover() { }
  el.addEventListener('wheel', e => {
    e.preventDefault();
    const p = local(e);
    if (S.adjust && e.altKey) { scaleMapAt(toWorld(p.x, p.y), Math.exp(-e.deltaY * .0015)); return }
    if (ctx.locked && ctx.locked()) return;
    const k = e.ctrlKey ? .01 : .0018; // ctrl = pellizco del trackpad
    zoomAt(p.x, p.y, Math.exp(-e.deltaY * k));
    clearTimeout(S.camT); S.camT = setTimeout(() => ctx.saveCam && ctx.saveCam(S.cam), 400);
  }, { passive: false });
  let spaceDown = false;
  addEventListener('keydown', e => { if (e.code === 'Space' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { spaceDown = true; el.classList.add('space') } });
  addEventListener('keyup', e => { if (e.code === 'Space') { spaceDown = false; el.classList.remove('space') } });
  new ResizeObserver(resize).observe(el);

  /* ---------- ajustar el mapa a la cuadrícula ---------- */
  function scaleMapAt(pw, f) {
    const m = mapState(), s = clamp(m.s * f, .02, 20), k = s / m.s;
    setMapLocal({ x: pw.x + (m.x - pw.x) * k, y: pw.y + (m.y - pw.y) * k, s });
    clearTimeout(S.mapT); S.mapT = setTimeout(() => ctx.saveMap(mapState()), 350);
    ctx.onMapScale && ctx.onMapScale(s);
  }
  function setMapScale(s, save = true) { // desde el control deslizante: escala respecto al centro de la pantalla
    const c = toWorld(S.w / 2, S.h / 2), m = mapState();
    scaleMapAt(c, s / m.s);
    if (!save) clearTimeout(S.mapT);
  }
  function calibrate(b) {
    const w = Math.abs(b.b.x - b.a.x), h = Math.abs(b.b.y - b.a.y);
    S.calib = false; el.classList.remove('calib'); HINT.hidden = !S.adjust;
    ctx.onCalib && ctx.onCalib(false);
    if (w < 4 || h < 4) return;
    const P = { x: Math.min(b.a.x, b.b.x), y: Math.min(b.a.y, b.b.y) };
    const k = CELL / ((w + h) / 2), m = mapState();
    let s = m.s * k;
    // Los mapas casi siempre tienen un número entero de casillas: si queda muy cerca, se redondea.
    if (S.imgW) { const n = S.imgW * s / CELL, r = Math.round(n); if (r > 0 && Math.abs(n - r) / r < .04) { s = r * CELL / S.imgW } }
    const kk = s / m.s;
    let nm = { s, x: P.x + (m.x - P.x) * kk, y: P.y + (m.y - P.y) * kk };
    nm.x += Math.round(P.x / CELL) * CELL - P.x; nm.y += Math.round(P.y / CELL) * CELL - P.y;
    setMapLocal(nm); ctx.saveMap(nm); ctx.onMapScale && ctx.onMapScale(nm.s);
  }
  function setSquaresAcross(n) {
    if (!S.imgW || !(n > 0)) return;
    const m = mapState(), s = n * CELL / S.imgW;
    const nm = { s, x: Math.round(m.x / CELL) * CELL, y: Math.round(m.y / CELL) * CELL };
    setMapLocal(nm); ctx.saveMap(nm); ctx.onMapScale && ctx.onMapScale(s);
  }
  function setAdjust(on) {
    S.adjust = !!on; el.classList.toggle('adjust', S.adjust);
    HINT.hidden = !S.adjust;
    HINT.textContent = 'Arrastra el mapa para moverlo · Alt + rueda para escalar';
    if (!on) { S.calib = false; el.classList.remove('calib') }
  }
  function startCalib() {
    S.calib = true; el.classList.add('calib'); HINT.hidden = false;
    HINT.textContent = 'Dibuja un recuadro justo sobre UNA casilla del mapa';
    ctx.onCalib && ctx.onCalib(true);
  }

  return {
    S, CELL, toWorld, toScreen, fit, fitMap, setScene, upsertTok, removeTok, select, tokScreen,
    setTool(t) { S.tool = t; el.dataset.tool = t; if (t !== 'measure') { meas = null; drawOverlay(); ctx.onMeasure && ctx.onMeasure(null) } },
    setAdjust, startCalib, setMapScale, setSquaresAcross, mapState, imgSize: () => ({ w: S.imgW, h: S.imgH }),
    setRemote(r) { remote = r || {}; drawOverlay() },
    setFog, covered, refreshFogged, visionChanged, seen, fogMode: m => { S.fogMode = { ...(S.fogMode || { t: 'r', k: 'rect' }), ...m } },
    ping(x, y, c) {
      const e = document.createElement('div'); e.className = 'ping'; e.style.setProperty('--c', c || '#c9a0ff');
      e.style.transform = `translate(${x}px,${y}px)`; e.style.setProperty('--z', 1 / S.cam.z);
      WT.appendChild(e); setTimeout(() => e.remove(), 2600);
    },
    // Encuadra un rectángulo del mundo (para seguir la vista del DM), con una transición corta
    follow(v) {
      if (!S.w || !v) return;
      const z = clamp(Math.min(S.w / v.ww, S.h / v.wh), .08, 6), to = { z, x: v.cx - S.w / 2 / z, y: v.cy - S.h / 2 / z }, from = { ...S.cam }, t0 = performance.now();
      cancelAnimationFrame(S.fol);
      const step = n => { const k = Math.min(1, (n - t0) / 220), e = 1 - Math.pow(1 - k, 3); S.cam = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, z: from.z + (to.z - from.z) * e }; applyCam(); if (k < 1) S.fol = requestAnimationFrame(step) };
      S.fol = requestAnimationFrame(step);
    },
    viewRect: () => ({ cx: S.cam.x + S.w / 2 / S.cam.z, cy: S.cam.y + S.h / 2 / S.cam.z, ww: S.w / S.cam.z, wh: S.h / S.cam.z }),
    ids: () => [...S.toks.keys()],
    setCam(c) { S.cam = { ...c }; applyCam() }, cam: () => ({ ...S.cam }),
    centerWorld: () => toWorld(S.w / 2, S.h / 2),
    refreshMine() { S.toks.forEach(o => o.el.classList.toggle('mine', !!ctx.canMove(o.d))) },
    redrawGrid() { gridDirty = true; schedule() },
    rect: () => el.getBoundingClientRect()
  };
}
