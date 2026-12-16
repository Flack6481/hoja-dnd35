// Imágenes (mapas y tokens) guardadas en la base de datos en trozos, sin Storage (que exige plan con tarjeta).
// Cada imagen se identifica por su hash: se sube una vez y cada dispositivo la guarda en IndexedDB.
const CH = 512 * 1024;
const urls = new Map(), pend = new Map();

function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('mesa-img', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('i');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function idbGet(k) { try { const d = await idb(); return await new Promise(r => { const q = d.transaction('i').objectStore('i').get(k); q.onsuccess = () => r(q.result || null); q.onerror = () => r(null) }) } catch (e) { return null } }
async function idbPut(k, v) { try { const d = await idb(); await new Promise(r => { const t = d.transaction('i', 'readwrite'); t.objectStore('i').put(v, k); t.oncomplete = r; t.onerror = r }) } catch (e) { } }

const b64 = buf => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s) };
const unb64 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u };

// Reduce y comprime: mapas hasta 4096 px por lado, tokens 256 px recortados en cuadrado.
export async function compress(file, kind) {
  const bmp = await createImageBitmap(file);
  let w = bmp.width, h = bmp.height, sx = 0, sy = 0, sw = w, sh = h;
  if (kind === 'token') { const m = Math.min(w, h); sx = (w - m) / 2; sy = (h - m) / 2; sw = sh = m; w = h = Math.min(256, m) }
  else { const k = Math.min(1, 4096 / Math.max(w, h)); w = Math.round(w * k); h = Math.round(h * k) }
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, sx, sy, sw, sh, 0, 0, w, h);
  bmp.close && bmp.close();
  const enc = (t, q) => new Promise(r => c.toBlob(r, t, q));
  let blob = await enc('image/webp', kind === 'token' ? .85 : .82);
  if (!blob || blob.type !== 'image/webp') blob = await enc('image/jpeg', .85);
  // Si queda muy pesado, se baja la calidad (el plan gratis de Firebase da 10 GB de descarga al mes).
  if (kind !== 'token' && blob.size > 3.5e6) blob = await enc(blob.type, .66);
  return { blob, w, h };
}

export async function upload(room, blob, onProg) {
  const buf = await blob.arrayBuffer();
  const dg = await crypto.subtle.digest('SHA-256', buf);
  const hash = [...new Uint8Array(dg)].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');
  await idbPut(hash, blob);
  const meta = await room.get('imgs/' + hash + '/meta').catch(() => null);
  if (meta) return hash;
  const s = b64(buf), n = Math.ceil(s.length / CH);
  for (let i = 0; i < n; i++) {
    await room.set('imgs/' + hash + '/c/' + i, s.slice(i * CH, (i + 1) * CH));
    onProg && onProg((i + 1) / (n + 1));
  }
  await room.set('imgs/' + hash + '/meta', { n, type: blob.type, size: blob.size, ts: room.TS });
  onProg && onProg(1);
  return hash;
}

// URL local de una imagen (desde el caché, o bajándola una sola vez).
export function imgURL(room, hash) {
  if (!hash) return Promise.resolve('');
  if (urls.has(hash)) return Promise.resolve(urls.get(hash));
  if (pend.has(hash)) return pend.get(hash);
  const p = (async () => {
    let blob = await idbGet(hash);
    if (!blob) {
      let meta = await room.get('imgs/' + hash + '/meta');
      for (let t = 0; !meta && t < 20; t++) { await new Promise(r => setTimeout(r, 1500)); meta = await room.get('imgs/' + hash + '/meta') }
      if (!meta) throw new Error('imagen no encontrada');
      const parts = await Promise.all([...Array(meta.n)].map((_, i) => room.get('imgs/' + hash + '/c/' + i)));
      blob = new Blob(parts.map(unb64), { type: meta.type });
      await idbPut(hash, blob);
    }
    const u = URL.createObjectURL(blob);
    urls.set(hash, u); pend.delete(hash);
    return u;
  })();
  p.catch(() => pend.delete(hash));
  pend.set(hash, p);
  return p;
}
