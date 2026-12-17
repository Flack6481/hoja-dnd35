// Panel lateral liviano con la hoja del jugador.
// La hoja (en este mismo sitio) deja un resumen de cada personaje en localStorage 'dnd35-sum-v1'
// cada vez que se guarda; aquí se lee, se escucha el evento 'storage' para cambios en vivo
// y se tira con los dados compartidos de la mesa.
import { $, esc, ls } from './ui.js';

const KEY = 'dnd35-sum-v1';
const AB = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const sg = n => (n < 0 ? '−' : '+') + Math.abs(n);

export function readSums() {
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); return s && s.ch ? s : null } catch (e) { return null }
}

// "1d6+1", "2d6+3 +1d6", "1d8-1" → { dice:[{n,d}], bonus }
export function parseDmg(s) {
  const dice = []; let bonus = 0;
  String(s || '').replace(/([+-]?)\s*(\d*)d(\d+)|([+-])\s*(\d+)(?![\dd])/gi, (m, sd, n, d, sb, b) => {
    if (d) dice.push({ n: +(n || 1), d: +d });
    else bonus += (sb === '-' ? -1 : 1) * +b;
    return m;
  });
  return dice.length ? { dice, bonus } : null;
}

export function createCharPanel(o) {
  const P = o.el, K = 'mesa-char-' + o.code, KL = 'mesa-chlink-' + o.code, KH = 'mesa-chhp-' + o.code;
  let sums = readSums(), q = '';
  const chosen = () => {
    if (!sums) return null; const ids = Object.keys(sums.ch);
    const own = ids.filter(id => !sums.ch[id].smp);
    let id = ls(K); if (!sums.ch[id]) id = own.includes(sums.cur) ? sums.cur : own[0] || ids[0];
    return id ? { id, c: sums.ch[id] } : null;
  };
  const linked = () => ls(KL) !== '0';

  // Vida: la hoja manda solo cuando cambia en la hoja, así no se pisa el daño que pone el DM.
  function syncHp(force) {
    const x = chosen(); if (!x || !linked()) return;
    const id = o.myTok(); if (!id) return;
    const t = o.tok(id) || {}, h = x.c.hp || {}, sig = x.id + ':' + h.c + '/' + h.m;
    if (!force && ls(KH) === sig && t.hp && t.hp.m != null) return;
    ls(KH, sig);
    if (!t.hp || t.hp.c !== h.c || t.hp.m !== h.m) o.saveHp(id, { c: h.c, m: h.m });
  }

  // Lo poco que el DM necesita ver del personaje enlazado (pub/chars/<uid>): nombre, vida, AC, iniciativa y salvaciones.
  let lastPub = null;
  function publish() {
    if (!o.publish) return;
    const x = chosen(), c = x && !x.c.smp && linked() ? x.c : null;
    const v = c ? { n: c.n || '', cls: c.cls || '', lvl: c.lvl || 0, hp: { c: c.hp.c ?? null, m: c.hp.m ?? null }, ac: c.ac, touch: c.touch, flat: c.flat, init: c.init, spd: c.spd, sv: c.sv } : null;
    const k = JSON.stringify(v); if (k === lastPub) return; lastPub = k;
    o.publish(v);
  }

  function roll(label, d, bonus) { o.roll({ label, dice: [{ n: 1, d }], bonus }) }

  function draw() {
    if (!P.classList.contains('on')) return;
    if (P.contains(document.activeElement) && document.activeElement.id === 'chq') { drawSkills(); return }
    const x = chosen();
    const head = `<header><h3>Character</h3><button class="x" type="button" aria-label="Cerrar">✕</button></header>`;
    if (!x) {
      P.innerHTML = head + `<p class="help">No encontré tu hoja en este navegador.</p>
        <p class="help">Abre <a href="../" target="_blank" rel="noopener">tu hoja ↗</a> en este mismo dispositivo y navegador (o importa tu personaje ahí). Tu personaje aparecerá aquí solo, sin recargar.</p>`;
      $('.x', P).onclick = o.close; return;
    }
    const c = x.c, ids = Object.keys(sums.ch), tid = o.myTok(), t = tid && o.tok(tid), th = t && t.hp;
    const hp = c.hp || {}, pct = Math.max(0, Math.min(100, (hp.c / (hp.m || 1)) * 100));
    P.innerHTML = head + `
      ${ids.length > 1 ? `<select id="chsel" aria-label="Personaje">${ids.map(id => `<option value="${esc(id)}" ${id === x.id ? 'selected' : ''}>${esc(sums.ch[id].n || 'Unnamed')}${sums.ch[id].smp ? ' (example)' : ''}</option>`).join('')}</select>` : ''}
      <div class="ch-h"><div><b>${esc(c.n || 'Unnamed')}</b><small>${esc(c.cls || '')}${c.lvl ? ' · Level ' + c.lvl : ''}</small></div>
        <a class="btn sm" href="../#hoja" target="_blank" rel="noopener" title="Abrir la hoja completa en otra pestaña. Lo que cambies ahí se ve aquí al instante.">Open sheet ↗</a></div>
      ${c.smp ? '<p class="help warn">Este es el personaje de ejemplo de la hoja. Crea o importa el tuyo y aparecerá aquí.</p>' : ''}
      <div class="ch-hp"><div class="ch-hpt"><span>HP</span><b>${hp.c ?? '—'}</b><small>/ ${hp.m ?? '—'}</small>
        ${th && (th.c !== hp.c || th.m !== hp.m) ? `<em title="Lo que muestra tu token en la mesa (el DM puede cambiarlo)">token ${th.c ?? '—'}/${th.m ?? '—'}</em>` : ''}</div>
        <i style="--p:${pct}%"></i>
        <label class="tg sm" title="Cuando cambias la vida en la hoja, tu token la copia. El DM puede seguir cambiándola en la mesa."><input type="checkbox" id="chlink" ${linked() ? 'checked' : ''}><span>Link HP to my token</span></label>
        ${tid ? '' : '<small class="help">Aún no tienes token en el mapa.</small>'}</div>
      <div class="ch-st">
        <div><small>AC</small><b>${c.ac}</b><em>T ${c.touch} · FF ${c.flat}</em></div>
        <button type="button" class="ch-r" data-r="init"><small>Init</small><b>${sg(c.init)}</b></button>
        <div><small>Speed</small><b>${c.spd}</b><em>ft</em></div>
        <div><small>BAB</small><b>${sg(c.bab)}</b></div>
        <button type="button" class="ch-r" data-r="grp"><small>Grapple</small><b>${sg(c.grp)}</b></button>
      </div>
      <h4>Saves</h4>
      <div class="chips">${[['fort', 'Fort'], ['ref', 'Ref'], ['will', 'Will']].map(([k, l]) => `<button type="button" class="rl" data-r="sv:${k}">${l} ${sg(c.sv[k])}</button>`).join('')}</div>
      <h4>Abilities</h4>
      <div class="ch-ab">${AB.map(a => `<button type="button" class="ch-r" data-r="ab:${a}"><small>${a.toUpperCase()}</small><b>${c.ab[a].t}</b><em>${sg(c.ab[a].m)}</em></button>`).join('')}</div>
      ${c.w && c.w.length ? `<h4>Weapons</h4><ul class="atks">${c.w.map((w, i) => {
        const its = String(w.it || sg(w.t)).split('/'), dm = parseDmg(w.dmg);
        return `<li><span>${esc(w.n)} <small>${esc([w.crit, w.rng].filter(Boolean).join(' · '))}</small></span>${its.map((b, j) => `<button type="button" class="rl" data-r="w:${i}:${j}">${esc(b.replace('-', '−'))}</button>`).join('')}${dm ? `<button type="button" class="rl dmg" data-r="d:${i}">${esc(w.dmg)}</button>` : ''}</li>`;
      }).join('')}</ul>` : ''}
      <h4>Skills</h4>
      <input id="chq" type="search" placeholder="Search skill…" value="${esc(q)}" aria-label="Buscar skill">
      <ul class="ch-sk"></ul>
      <p class="help">Toca un número para tirarlo. Se actualiza solo cuando guardas la hoja en este navegador.${o.isDM() ? ' Tus tiradas siguen el interruptor Public/Hidden.' : ''}</p>`;
    $('.x', P).onclick = o.close;
    drawSkills();
  }
  function drawSkills() {
    const x = chosen(), U = $('.ch-sk', P); if (!x || !U) return;
    const n = q.trim().toLowerCase();
    const list = (x.c.sk || []).map((s, i) => ({ ...s, i })).filter(s => !n || s.n.toLowerCase().includes(n));
    U.innerHTML = list.map(s => `<li class="${s.r ? 'tr' : ''}${s.tr && !s.r ? ' no' : ''}"><button type="button" data-r="sk:${s.i}" ${s.tr && !s.r ? 'title="Solo entrenada: sin ranks no se puede usar"' : ''}><span>${esc(s.n)}</span><b>${sg(s.t)}</b></button></li>`).join('') || '<li class="help">Nada con ese nombre.</li>';
  }

  P.addEventListener('click', e => {
    const b = e.target.closest('[data-r]'), x = chosen(); if (!b || !x) return;
    const c = x.c, nm = c.n || 'Character', r = b.dataset.r.split(':');
    if (r[0] === 'init') roll(nm + ' · Initiative', 20, c.init);
    else if (r[0] === 'grp') roll(nm + ' · Grapple', 20, c.grp);
    else if (r[0] === 'sv') roll(nm + ' · ' + { fort: 'Fortitude', ref: 'Reflex', will: 'Will' }[r[1]], 20, c.sv[r[1]]);
    else if (r[0] === 'ab') roll(nm + ' · ' + r[1].toUpperCase() + ' check', 20, c.ab[r[1]].m);
    else if (r[0] === 'sk') { const s = c.sk[+r[1]]; roll(nm + ' · ' + s.n, 20, s.t) }
    else if (r[0] === 'w') { const w = c.w[+r[1]], its = String(w.it || sg(w.t)).split('/'); roll(nm + ' · ' + w.n + (its.length > 1 ? ' (' + (+r[2] + 1) + ')' : ''), 20, parseInt(its[+r[2]].replace('−', '-'), 10) || 0) }
    else if (r[0] === 'd') { const w = c.w[+r[1]], dm = parseDmg(w.dmg); if (dm) o.roll({ label: nm + ' · ' + w.n + ' dmg', dice: dm.dice, bonus: dm.bonus }) }
  });
  P.addEventListener('change', e => {
    if (e.target.id === 'chsel') { ls(K, e.target.value); draw(); syncHp(true); publish() }
    else if (e.target.id === 'chlink') { ls(KL, e.target.checked ? '1' : '0'); if (e.target.checked) syncHp(true); publish() }
  });
  P.addEventListener('input', e => { if (e.target.id === 'chq') { q = e.target.value; drawSkills() } });
  addEventListener('storage', e => { if (e.key === KEY) { sums = readSums(); draw(); syncHp(); publish() } });

  return {
    draw, syncHp, publish,
    // Para poner el token del jugador con el nombre y la vida de su personaje.
    current: () => { const x = chosen(); return x && !x.c.smp ? x.c : null },
    linked,
    refresh() { sums = readSums(); draw() }
  };
}
