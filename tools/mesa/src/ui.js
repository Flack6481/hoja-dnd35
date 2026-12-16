export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v) } catch (e) { return null } };
export const COLORS = ['#c9a0ff', '#ff70ae', '#45d0c0', '#f0b85a', '#8fb4ff', '#6ee7a0', '#ff7a7a', '#e6d6ff', '#d8b46a', '#5ec8ff'];
export const initials = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '?';

export function toast(t, ms = 2600) {
  const e = $('#toast'); e.textContent = t; e.classList.add('on');
  clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove('on'), ms);
}

// Diálogo simple: devuelve el elemento; se cierra con Esc, con la ✕ o tocando fuera.
export function dialog(title, html, opts = {}) {
  const w = document.createElement('div');
  w.className = 'dlg-w';
  w.innerHTML = `<div class="dlg ${opts.cls || ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header><h2>${esc(title)}</h2><button class="x" type="button" aria-label="Cerrar">✕</button></header><div class="dlg-b">${html}</div></div>`;
  document.body.appendChild(w);
  const close = () => { if (!w.isConnected) return; w.classList.remove('on'); setTimeout(() => w.remove(), 220); removeEventListener('keydown', k); opts.onClose && opts.onClose() };
  const k = e => { if (e.key === 'Escape') close() };
  addEventListener('keydown', k);
  w.addEventListener('pointerdown', e => { if (e.target === w) close() });
  $('.x', w).onclick = close;
  requestAnimationFrame(() => w.classList.add('on'));
  w.close = close;
  const f = $('input,select,textarea,button:not(.x)', w); if (f && !opts.noFocus && matchMedia('(pointer:fine)').matches) f.focus();
  return w;
}
