// Service worker: permite instalar la hoja y usarla sin conexión.
const CACHE = 'dnd35-42faed7439';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png', './dice3d.js', './spells35.js', './monsters35.js', './ref35.js', './feats35.js', './bg/aivazovsky-ninth-wave.jpg', './bg/bierstadt-sierra.jpg', './bg/friedrich-wanderer.jpg', './bg/martin-wrath.jpg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('dnd35-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const url = new URL(r.url);
  // La mesa virtual (/mesa/) se maneja sola: no se guarda en este caché.
  if (url.origin === location.origin && url.pathname.includes('/mesa/')) return;
  // La página: primero la red (para recibir mejoras), si no hay conexión, la copia guardada.
  if (r.mode === 'navigate') {
    e.respondWith(fetch(r).then(res => { const cp = res.clone(); caches.open(CACHE).then(c => c.put('./index.html', cp)); return res; })
      .catch(() => caches.match('./index.html')));
    return;
  }
  // Fuentes de Google y archivos propios: copia guardada, y se actualiza por detrás.
  if (url.origin === location.origin || /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(caches.open(CACHE).then(async c => {
      const hit = await c.match(r);
      const net = fetch(r).then(res => { if (res.ok || res.type === 'opaque') c.put(r, res.clone()); return res; }).catch(() => hit);
      return hit || net;
    }));
  }
});
