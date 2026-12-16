// Monstruos para la mesa: bestiario del SRD (monsters35.js de la hoja), "Mis criaturas" de la hoja y fichas propias.
// La ficha usa los mismos campos que "Mis criaturas" de la hoja.
export const MF = [['n', 'Name'], ['k', 'Size/Type'], ['cr', 'CR'], ['hp', 'Hit Dice'], ['ac', 'Armor Class'], ['ini', 'Initiative'], ['spd', 'Speed'], ['bag', 'Base Attack/Grapple'], ['atk', 'Attack'], ['fat', 'Full Attack'], ['sv', 'Saves'], ['abl', 'Abilities'], ['xr', 'Other'], ['sq', 'Special'], ['x', 'Notes'], ['src', 'Source link']];
const LBL = { 'hit dice': 'hp', 'initiative': 'ini', 'speed': 'spd', 'armor class': 'ac', 'base attack/grapple': 'bag', 'attack': 'atk', 'full attack': 'fat', 'saves': 'sv', 'abilities': 'abl', 'challenge rating': 'cr', 'special attacks': 'xr', 'special qualities': 'xr', 'space/reach': 'xr', 'skills': 'xr', 'feats': 'xr' };

let loading = null;
export function loadSRD() {
  if (window.MON35) return Promise.resolve(window.MON35);
  if (loading) return loading;
  loading = new Promise((res, rej) => { const s = document.createElement('script'); s.src = '../monsters35.js'; s.onload = () => window.MON35 ? res(window.MON35) : rej(new Error('vacío')); s.onerror = () => { loading = null; rej(new Error('no cargó')) }; document.head.appendChild(s) });
  return loading;
}
export const srdURL = m => window.MON35.src + m.p + '#' + m.a;

function put(o, k, v) { v = String(v || '').replace(/\s+/g, ' ').trim(); if (!v) return; if (k === 'xr') o.xr = (o.xr ? o.xr + '\n' : '') + v; else if (!o[k]) o[k] = v }
// Ficha del SRD a partir del bloque de estadísticas ya guardado en monsters35.js
export function fromSRD(m) {
  const o = { n: m.n, k: m.t || m.k || '', cr: m.cr || '', src: srdURL(m) };
  if (!m.h) return o; // Product Identity: solo nombre, tipo y link
  const d = new DOMParser().parseFromString(m.h, 'text/html');
  d.querySelectorAll('.msb > div').forEach(div => {
    const b = div.querySelector('b'); if (!b) return;
    const lab = b.textContent.trim(), val = div.textContent.slice(b.textContent.length).trim();
    const k = LBL[lab.toLowerCase()]; if (!k) return;
    put(o, k, k === 'xr' ? lab + ': ' + val : val);
  });
  return o;
}
// Ficha a partir de un texto pegado ("Hit Dice: 2d8+4 (13 hp)", una línea por dato)
export function fromText(txt) {
  const o = {}, lines = String(txt || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const keys = Object.keys(LBL).sort((a, b) => b.length - a.length);
  lines.forEach((l, i) => {
    const low = l.toLowerCase(), k = keys.find(x => low.startsWith(x));
    if (k) { const v = l.slice(k.length).replace(/^[\s:\t]+/, ''); put(o, LBL[k], LBL[k] === 'xr' ? l.slice(0, k.length) + ': ' + v : v) }
    else if (i === 0 && !o.n) o.n = l;
    else if (i === 1 && !o.k && /(fine|diminutive|tiny|small|medium|large|huge|gargantuan|colossal)/i.test(l)) o.k = l;
    else o.x = (o.x ? o.x + '\n' : '') + l;
  });
  return o;
}
export function cellsOf(sh) {
  const sp = String(sh.xr || '').match(/Space\/Reach:\s*(\d+(?:\.\d+)?|2½|2 1\/2)\s*ft/i);
  if (sp) { const f = parseFloat(sp[1]) || 5; return Math.max(1, Math.round(f / 5)) }
  const t = String(sh.k || '').toLowerCase();
  return /colossal/.test(t) ? 6 : /gargantuan/.test(t) ? 4 : /huge/.test(t) ? 3 : /large/.test(t) ? 2 : 1;
}
const diceOf = s => { const m = String(s || '').match(/(\d+)\s*d\s*(\d+)\s*([+\-–]\s*\d+)?/i); return m ? { n: +m[1], d: +m[2], b: m[3] ? parseInt(m[3].replace('–', '-').replace(/\s/g, ''), 10) : 0 } : null };
export function hpOf(sh, roll) {
  const avg = String(sh.hp || '').match(/\((\d+)\s*hp\)/i), dc = diceOf(sh.hp);
  if (roll && dc) { let t = dc.b; for (let i = 0; i < dc.n; i++) t += 1 + Math.floor(Math.random() * dc.d); return Math.max(1, t) }
  if (avg) return +avg[1];
  if (dc) return Math.max(1, Math.floor(dc.n * (dc.d + 1) / 2) + dc.b);
  const n = parseInt(sh.hp, 10); return n > 0 ? n : 0;
}
const num = s => { const m = String(s || '').replace(/–/g, '-').match(/[+-]?\d+/); return m ? parseInt(m[0], 10) : 0 };
// Ataques que se pueden tirar: "Falchion +4 melee (2d4+4/18–20) or javelin +1 ranged (1d6+3)"
export function attacks(sh) {
  const out = [], seen = new Set();
  for (const f of ['atk', 'fat']) {
    String(sh[f] || '').replace(/–/g, '-').split(/;|\bor\b|\band\b|,(?![^()]*\))/i).forEach(part => {
      const m = part.trim().match(/^(?:(\d+)\s+)?(.+?)\s+([+-]\d+)(?:\/[+-]\d+)*\s+(melee|ranged)(?:\s+touch)?\s*\(([^)]*)\)/i);
      if (!m) return;
      const name = m[2].replace(/^\w/, c => c.toUpperCase()), dmg = diceOf(m[5]), cm = m[5].match(/(\d+)\s*-\s*20/);
      const key = name + m[3] + m[5]; if (seen.has(key)) return; seen.add(key);
      out.push({ name, n: +(m[1] || 1), bonus: parseInt(m[3], 10), kind: m[4].toLowerCase(), dmg, dmgTxt: m[5].trim(), crit: cm ? +cm[1] : 20 });
    });
  }
  return out;
}
export function saves(sh) {
  const s = String(sh.sv || '').replace(/–/g, '-'), g = k => { const m = s.match(new RegExp(k + '\\s*([+-]?\\d+)', 'i')); return m ? parseInt(m[1], 10) : null };
  return [['Fort', g('Fort')], ['Ref', g('Ref')], ['Will', g('Will')]].filter(x => x[1] != null);
}
export const initOf = sh => num(sh.ini);
// "Mis criaturas" e imágenes del bestiario de la hoja (mismo sitio, mismo navegador del DM)
export function hojaLocal() {
  let camp = {}, img = {};
  try { camp = JSON.parse(localStorage.getItem('dnd35-camp-v1') || '{}') || {} } catch (e) { }
  try { img = JSON.parse(localStorage.getItem('dnd35-mimg-v1') || '{}') || {} } catch (e) { }
  return { mine: Array.isArray(camp.mine) ? camp.mine : [], img };
}
