// Tablero: cámara (mover y zoom), mapa ajustable, cuadrícula, tokens, flecha de movimiento y regla.
import { esc, initials } from './ui.js';

export const CELL = 70; // px de mundo por casilla de 5 ft
// Distancia 3.5: las diagonales alternan 5 y 10 ft.
export const feet = (a, b) => { const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y), d = Math.min(dx, dy), s = Math.max(dx, dy) - d; return 5 * (s + d + Math.floor(d / 2)) };
const SVGNS = 'http://www.w3.org/2000/svg';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createBoard(el, ctx) {
  el.innerHTML = `<div class="w w-map"><img class="map" alt="" draggable="false"></div><canvas class="grid" aria-hidden="true"></canvas><div class="w w-tok"></div><svg class="ov" aria-hidden="true"></svg><div class="adj-hint" hidden></div>`;
  const WM = el.querySelector('.w-map'), WT = el.querySelector('.w-tok'), MAP = el.querySelector('.map'), GC = el.querySelector('.grid'), OV = el.querySelector('.ov'), HINT = el.querySelector('.adj-hint');
  const g = GC.getContext('2d');
  const S = {
    cam: { x: -CELL * 2, y: -CELL * 2, z: 1 }, scene: null, tool: 'select', adjust: false, calib: false,
    toks: new Map(), sel: null, imgW: 0, imgH: 0, w: 0, h: 0
  };
  let raf = 0, gridDirty = true;

  /* ---------- cámara ---------- */
  const toWorld = (sx, sy) => ({ x: sx / S.cam.z + S.cam.x, y: sy / S.cam.z + S.cam.y });
  const toScreen = (wx, wy) => ({ x: (wx - S.cam.x) * S.cam.z, y: (wy - S.cam.y) * S.cam.z });
  const local = e => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } };
  function applyCam() {
    const t = `translate(${-S.cam.x * S.cam.z}px,${-S.cam.y * S.cam.z}px) scale(${S.cam.z})`;
    WM.style.transform = t; WT.style.transform = t;
    gridDirty = true; schedule(); drawOverlay();
    ctx.onCam && ctx.onCam(S.cam);
  }
  function zoomAt(sx, sy, f) {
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
    OV.setAttribute('viewBox', `0 0 ${r.width} ${r.height}`);
    gridDirty = true; schedule(); drawOverlay();
  }
  function schedule() { if (!raf) raf = requestAnimationFrame(frame) }
  function frame() {
    raf = 0;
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
  function tokHTML(t) {
    const c = t.color || '#c9a0ff';
    return `<div class="tk-in" style="--c:${esc(c)}">${t.imgUrl ? `<img src="${esc(t.imgUrl)}" alt="" draggable="false">` : `<span>${esc(initials(t.name))}</span>`}</div><div class="tk-n">${esc(t.name || '')}</div>`;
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
    o.d = t;
    const key = [t.name, t.color, t.imgUrl].join('|');
    if (key !== o.key) { o.el.innerHTML = tokHTML(t); o.key = key }
    o.el.classList.toggle('mine', !!ctx.canMove(t));
    o.el.classList.toggle('ghost', !!t.ghost);
    o.el.classList.toggle('sel', S.sel === id);
    if (!(drag && drag.id === id)) posTok(o, moved && o.placed);
    o.placed = true;
  }
  function removeTok(id) {
    const o = S.toks.get(id); if (!o) return;
    o.el.classList.add('out'); setTimeout(() => o.el.remove(), 250);
    S.toks.delete(id); if (S.sel === id) select(null);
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
    if (ctx.mod('arrow')) for (const k in remote) { // flechas de los demás, en vivo
      const r = remote[k], o = r && S.toks.get(r.t);
      if (!o || (drag && drag.id === r.t)) continue;
      const sz = (o.d.size || 1) * CELL / 2, ft = feet(o.d, r);
      if (!ft) continue;
      s += `<rect class="ghost" x="${toScreen(r.x * CELL, 0).x}" y="${toScreen(0, r.y * CELL).y}" width="${sz * 2 * S.cam.z}" height="${sz * 2 * S.cam.z}" rx="${sz * S.cam.z}"/>`;
      s += line({ x: o.d.x * CELL + sz, y: o.d.y * CELL + sz }, { x: r.x * CELL + sz, y: r.y * CELL + sz }, 'move other', ft + ' ft');
    }
    if (calibBox) {
      const A = toScreen(calibBox.a.x, calibBox.a.y), B = toScreen(calibBox.b.x, calibBox.b.y);
      s += `<rect class="calib" x="${Math.min(A.x, B.x)}" y="${Math.min(A.y, B.y)}" width="${Math.abs(B.x - A.x)}" height="${Math.abs(B.y - A.y)}"/>`;
    }
    OV.innerHTML = s;
  }

  /* ---------- punteros: mover tokens, medir, desplazar y zoom ---------- */
  const ptrs = new Map();
  let pan = null, pinch = null, mapDrag = null, calibBox = null, down = null;
  el.addEventListener('contextmenu', e => e.preventDefault());
  el.addEventListener('pointerdown', e => {
    el.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, local(e));
    if (ptrs.size === 2) { // dos dedos: zoom y desplazar, se cancela lo demás
      cancelDrag(); meas = null; mapDrag = null; calibBox = null; pan = null; drawOverlay();
      const [p, q] = [...ptrs.values()];
      pinch = { d: Math.hypot(p.x - q.x, p.y - q.y), c: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 } };
      return;
    }
    if (ptrs.size > 2) return;
    const p = local(e), w = toWorld(p.x, p.y);
    down = { p, t: performance.now() };
    if (e.button === 1 || e.button === 2 || spaceDown) { pan = { p, cam: { ...S.cam } }; el.classList.add('panning'); return }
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
    pan = { p, cam: { ...S.cam } };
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
    setTool(t) { S.tool = t; el.dataset.tool = t; if (t !== 'measure') { meas = null; drawOverlay() } },
    setAdjust, startCalib, setMapScale, setSquaresAcross, mapState, imgSize: () => ({ w: S.imgW, h: S.imgH }),
    setRemote(r) { remote = r || {}; drawOverlay() },
    ids: () => [...S.toks.keys()],
    setCam(c) { S.cam = { ...c }; applyCam() }, cam: () => ({ ...S.cam }),
    centerWorld: () => toWorld(S.w / 2, S.h / 2),
    refreshMine() { S.toks.forEach(o => o.el.classList.toggle('mine', !!ctx.canMove(o.d))) },
    redrawGrid() { gridDirty = true; schedule() },
    rect: () => el.getBoundingClientRect()
  };
}
