// Adaptador de "sala". La mesa y sus módulos solo usan esto, nunca el backend directo.
// Rutas relativas a la sala: rooms/<code>/...
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newCode = () => { const a = new Uint32Array(6); crypto.getRandomValues(a); return [...a].map(x => ALPHA[x % ALPHA.length]).join('') };
export const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
export const validCode = s => /^[A-HJ-NP-Z2-9]{6}$/.test(s);

export function openRoom(be, code) {
  const base = 'rooms/' + code + '/';
  const P = x => base + x;
  return {
    code, be, TS: be.TS, now: be.now,
    on: (x, cb, e) => be.on(P(x), cb, e),
    onChild: (x, h, o) => be.onChild(P(x), h, o),
    get: x => be.get(P(x)),
    set: (x, v) => be.set(P(x), v),
    update: (x, v) => be.update(P(x), v),
    remove: x => be.remove(P(x)),
    key: x => be.key(P(x)),
    // Varias rutas a la vez, atómico: {'pub/tokens/a': {...}, 'dm/tokens/a': null}
    multi: o => be.update('rooms/' + code, o),
    presence(uid) {
      return be.connected(on => {
        if (!on) return;
        be.onDisconnect(P('presence/' + uid)).then(() => be.set(P('presence/' + uid), be.TS)).catch(() => {});
      });
    }
  };
}

export async function createRoom(be, user, name) {
  for (let t = 0; t < 6; t++) {
    const code = newCode();
    try {
      await be.set('rooms/' + code + '/meta', { dm: user.uid, name: name || 'Mesa', created: be.TS, v: 1 });
    } catch (e) { continue } // ya existía: otro código
    await be.set('users/' + user.uid + '/rooms/' + code, { name: name || 'Mesa', dm: true, ts: be.TS });
    return code;
  }
  throw new Error('No se pudo crear la mesa');
}

export async function joinRoom(be, user, code, member) {
  const meta = await be.get('rooms/' + code + '/meta');
  if (!meta) return null;
  const old = await be.get('rooms/' + code + '/members/' + user.uid).catch(() => null);
  await be.set('rooms/' + code + '/members/' + user.uid, { ...(old || {}), ...member, joined: (old && old.joined) || be.TS });
  await be.set('users/' + user.uid + '/rooms/' + code, { name: meta.name || 'Mesa', dm: meta.dm === user.uid, ts: be.TS });
  return meta;
}
