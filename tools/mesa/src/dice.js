// Bandeja de dados compartida: quien tira genera los números y los manda; cada pantalla anima esos mismos valores.
import { IC } from './dicons.js';
import { $, esc, ls, toast } from './ui.js';

const PHYS = [4, 6, 8, 10, 12, 20];
const sg = n => (n < 0 ? '−' : '+') + Math.abs(n);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const icon = (n, v) => { const o = IC[n] || IC[n <= 3 ? 6 : 10]; v = v ?? n; const two = String(v).length > 1, fs = two ? (n === 20 ? 9.5 : n === 8 || n === 4 ? 9 : 10.5) : (n === 20 || n === 8 ? 11 : 13); return `<svg viewBox="0 0 40 40" aria-hidden="true"><path class="s" d="${o.s}"/><path class="ff" d="${o.f}"/><path class="b" d="${o.b}"/><path class="e" d="${o.e}"/><text x="${o.tx}" y="${o.ty}" style="font-size:${fs}px">${v}</text></svg>` };
const rnd = n => { const a = new Uint32Array(1), lim = Math.floor(4294967296 / n) * n; let x; do { crypto.getRandomValues(a); x = a[0] } while (x >= lim); return x % n + 1 };

export function createDice(o) {
  // o: {room, me:{uid}, who:()=>({n,c}), isDM:()=>bool, hidden:()=>bool, area:()=>rect, from:(uid)=>{x,y}|null, mod:(id)=>bool}
  const T = $('#tray'), LOG = $('#dlog'), RES = $('#dres'), D2 = $('#d2'), SW = $('#dsw'), FAB = $('#dfab');
  let mode = ls('mesa-dice') || (reduce ? '2d' : '3d'), busy = false, hideT = 0, ld = null;
  const queue = [], seen = new Set(), log = new Map();
  const t0 = o.room.now();
  $('#dg').innerHTML = [20, 12, 10, 8, 6, 4].map(n => `<button class="die" type="button" data-d="${n}" title="Tirar d${n}" aria-label="Tirar d${n}">${icon(n)}<span>d${n}</span></button>`).join('');
  FAB.innerHTML = icon(20, '');
  const setSw = () => { SW.textContent = mode === '3d' ? '3D' : '2D'; SW.title = mode === '3d' ? 'Animación 3D. Toca para usar 2D, más liviana' : 'Animación 2D. Toca para usar 3D' };
  setSw();
  SW.onclick = () => { mode = mode === '3d' ? '2d' : '3d'; ls('mesa-dice', mode); setSw(); warm(); toast(mode === '3d' ? 'Dados en 3D' : 'Dados en 2D (más livianos)') };
  FAB.onclick = () => { const op = T.classList.toggle('open'); FAB.setAttribute('aria-expanded', op); if (op) warm() };

  function load3D() {
    if (window.Dice3D) return Promise.resolve(window.Dice3D);
    if (ld) return ld;
    ld = new Promise((res, rej) => { const s = document.createElement('script'); s.src = '../dice3d.js'; s.async = true; s.onload = () => window.Dice3D ? res(window.Dice3D) : rej(new Error('vacío')); s.onerror = () => { ld = null; s.remove(); rej(new Error('no cargó')) }; document.head.appendChild(s) });
    return ld;
  }
  const warm = () => { if (mode === '3d') load3D().then(D => D.prewarm && D.prewarm('dark')).catch(() => { }) };
  T.addEventListener('pointerenter', warm, { once: true });
  setTimeout(warm, 2500);

  function roll2D(list, ar) {
    return new Promise(res => {
      const show = list.slice(0, 12);
      D2.innerHTML = show.map(x => `<div class="dd sh">${icon(x.sides, rnd(x.sides))}</div>`).join('');
      D2.style.left = (ar.x0 + ar.x1) / 2 + 'px'; D2.style.top = (ar.y0 + ar.y1) / 2 + 'px'; D2.classList.add('on');
      const els = [...D2.children], s0 = performance.now(); let left = els.length;
      const iv = setInterval(() => {
        const t = performance.now() - s0;
        els.forEach((e, k) => {
          if (e.dataset.f) return; const tx = e.querySelector('text');
          if (t >= (reduce ? 0 : 600 + k * 110)) { e.dataset.f = 1; e.classList.remove('sh'); e.classList.add('ld'); tx.textContent = show[k].value; if (--left === 0) { clearInterval(iv); setTimeout(res, reduce ? 0 : 350) } }
          else tx.textContent = rnd(show[k].sides);
        });
      }, 55);
    });
  }
  const listOf = r => (r.d || []).map(x => ({ sides: x[0], value: x[1] }));
  function showRes(r, pts) {
    const list = listOf(r), f = list[0] || {};
    let cls = list.length === 1 && f.sides === 20 ? (f.value === 20 ? 'n20' : f.value === 1 ? 'n1' : '') : '';
    let br = list.map(x => x.value).join(' + '); if (r.b) br += ' ' + sg(r.b).replace(/^(.)/, '$1 ');
    RES.className = r.h ? 'hid' : '';
    RES.innerHTML = `<small><i style="background:${esc(r.c || '#c9a0ff')}"></i>${esc(r.n || '')}${r.h ? ' · oculta' : ''}</small><small class="lb">${esc(r.l || '')}</small><b>${r.t}</b>${list.length > 1 || r.b ? `<span>${esc(br)}</span>` : ''}`;
    let x, y;
    if (pts && pts.length) { x = pts.reduce((s, p) => s + p.x, 0) / pts.length; y = Math.min(...pts.map(p => p.y)) - 60 }
    else { const b = D2.getBoundingClientRect(); x = b.left + b.width / 2; y = b.top - 14 }
    RES.style.left = Math.max(100, Math.min(innerWidth - 100, x)) + 'px';
    RES.style.top = Math.max(64 + RES.offsetHeight, y) + 'px';
    void RES.offsetWidth; RES.className = 'on ' + cls + (r.h ? ' hid' : '');
    return cls;
  }
  function hide() { clearTimeout(hideT); RES.classList.remove('on'); D2.classList.remove('on'); if (window.Dice3D) window.Dice3D.fade() }
  async function play(r) {
    if (busy) { if (queue.length < 4) queue.push(r); return }
    busy = true; clearTimeout(hideT); RES.classList.remove('on'); D2.classList.remove('on');
    try {
      const list = listOf(r), ar = o.area();
      const from = o.from(r.uid) || { x: innerWidth - 40, y: innerHeight * .45 };
      let pts = null, ok = false;
      if (mode === '3d' && o.mod('dice3d')) {
        try {
          const D = await load3D(); if (!D.supported()) throw new Error('sin WebGL');
          const ph = list.filter(x => PHYS.includes(x.sides)).slice(0, 16);
          if (ph.length) { pts = await D.roll(ph, { from, theme: 'dark', area: ar }); ok = true }
        } catch (e) { mode = '2d'; setSw(); toast('Este dispositivo no pudo mostrar los dados en 3D. Uso la animación 2D.') }
      }
      if (!ok) await roll2D(list, ar);
      showRes(r, pts);
      hideT = setTimeout(hide, queue.length ? 2200 : 4800);
    } finally {
      busy = false;
      if (queue.length) setTimeout(() => play(queue.shift()), 500);
    }
  }
  function drawLog() {
    const a = [...log.values()].sort((x, y) => (y.ts || 0) - (x.ts || 0)).slice(0, 30);
    LOG.innerHTML = a.map(e => {
      const l = listOf(e), f = l[0] || {}, cls = l.length === 1 && f.sides === 20 ? (f.value === 20 ? 'n20' : f.value === 1 ? 'n1' : '') : '';
      return `<li class="${cls}${e.h ? ' hid' : ''}" title="${esc(e.n)}: ${esc(e.l)} = ${e.t}"><b>${e.t}</b><small><i style="background:${esc(e.c || '#c9a0ff')}"></i>${esc(e.n || '')}<span class="lf"> · ${esc(e.l || '')}</span>${e.h ? ' <em>oculta</em>' : ''}</small></li>`;
    }).join('');
  }
  const onAdd = hid => (k, r) => {
    if (!r) return; if (hid) r.h = 1;
    log.set(k, r); drawLog();
    if (!seen.has(k) && (r.ts || 0) >= t0 - 3000) play(r);
    seen.add(k);
  };
  const subs = [o.room.onChild('pub/rolls', { add: onAdd(false), remove: k => { log.delete(k); drawLog() } }, { last: 30 })];
  let dmSub = null;
  function syncDM() { if (o.isDM() && !dmSub) dmSub = o.room.onChild('dm/rolls', { add: onAdd(true), remove: k => { log.delete(k); drawLog() } }, { last: 30 }) }
  syncDM();

  // spec: {label, dice:[{n,d}], bonus}
  async function roll(spec) {
    const list = []; spec.dice.forEach(gp => { const n = Math.max(1, Math.min(40, gp.n | 0)); for (let k = 0; k < n; k++) list.push([gp.d, rnd(gp.d)]) });
    const tot = list.reduce((s, x) => s + x[1], 0) + (spec.bonus || 0);
    const w = o.who(), hid = o.isDM() && o.hidden();
    const r = { uid: o.me.uid, n: w.n, c: w.c, l: spec.label, d: list, b: spec.bonus || 0, t: tot, ts: o.room.TS };
    const path = hid ? 'dm/rolls' : 'pub/rolls';
    const k = o.room.key(path); seen.add(k);
    const local = { ...r, ts: o.room.now(), h: hid ? 1 : 0 };
    log.set(k, local); drawLog();
    o.room.set(path + '/' + k, r).catch(e => toast('No se pudo enviar la tirada: ' + (e.code || e.message)));
    play(local);
  }
  $('#dg').addEventListener('click', e => {
    const b = e.target.closest('.die'); if (!b) return;
    const d = +b.dataset.d, n = Math.max(1, Math.min(20, parseInt($('#dq').value, 10) || 1)), m = parseInt($('#dmod').value, 10) || 0;
    $('#dq').value = n; roll({ label: n + 'd' + d + (m ? sg(m) : ''), dice: [{ n, d }], bonus: m });
  });
  document.addEventListener('pointerdown', e => { if (busy || !RES.classList.contains('on')) return; if (T.contains(e.target) || FAB.contains(e.target)) return; hide() }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && RES.classList.contains('on')) hide() });
  return { roll, syncDM, destroy() { subs.forEach(f => f()); dmSub && dmSub(); hide() } };
}
