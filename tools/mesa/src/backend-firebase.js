// Backend de Firebase para la mesa. Es lo ÚNICO que conoce Firebase:
// para cambiar a un servidor propio basta escribir otro archivo con los mismos métodos.
import { initializeApp } from 'firebase/app';
import {
  getAuth, onAuthStateChanged, signInAnonymously, GoogleAuthProvider, signInWithPopup,
  signInWithCredential, linkWithPopup, signOut, connectAuthEmulator, updateProfile
} from 'firebase/auth';
import {
  getDatabase, ref, onValue, onChildAdded, onChildChanged, onChildRemoved, get, set, update,
  push, remove, serverTimestamp, onDisconnect, query, limitToLast, connectDatabaseEmulator
} from 'firebase/database';

const pub = u => u && { uid: u.uid, anon: u.isAnonymous, name: u.displayName || '', email: u.email || '', photo: u.photoURL || '' };

export function firebaseBackend(cfg, opts = {}) {
  const app = initializeApp(cfg);
  const auth = getAuth(app);
  const db = getDatabase(app);
  if (opts.emulator) {
    connectAuthEmulator(auth, 'http://' + opts.emulator + ':9099', { disableWarnings: true });
    connectDatabaseEmulator(db, opts.emulator, 9000);
  }
  const R = p => ref(db, p);
  let offset = 0;
  onValue(R('.info/serverTimeOffset'), s => { offset = s.val() || 0 });
  const ready = new Promise(res => { const off = onAuthStateChanged(auth, u => { off(); res(pub(u)) }) });
  return {
    name: 'firebase',
    TS: serverTimestamp(),
    now: () => Date.now() + offset,
    auth: {
      ready,
      user: () => pub(auth.currentUser),
      onUser: cb => onAuthStateChanged(auth, u => cb(pub(u))),
      async anon() { if (!auth.currentUser) await signInAnonymously(auth); return pub(auth.currentUser) },
      // Con Google: si ya entraste como invitado se vincula la cuenta (mismo uid, no pierdes tus mesas).
      async google() {
        const p = new GoogleAuthProvider();
        const u = auth.currentUser;
        if (u && u.isAnonymous) {
          try { await linkWithPopup(u, p); await u.reload(); return pub(auth.currentUser) }
          catch (e) {
            const c = GoogleAuthProvider.credentialFromError(e);
            if (c && /already-in-use/.test(e.code || '')) { await signInWithCredential(auth, c); return pub(auth.currentUser) }
            throw e;
          }
        }
        await signInWithPopup(auth, p);
        return pub(auth.currentUser);
      },
      async setName(n) { if (auth.currentUser) await updateProfile(auth.currentUser, { displayName: n }) },
      signOut: () => signOut(auth)
    },
    on: (p, cb, err) => onValue(R(p), s => cb(s.val()), err),
    onChild(p, h, o = {}) {
      const q = o.last ? query(R(p), limitToLast(o.last)) : R(p);
      const offs = [];
      if (h.add) offs.push(onChildAdded(q, s => h.add(s.key, s.val()), h.err));
      if (h.change) offs.push(onChildChanged(q, s => h.change(s.key, s.val()), h.err));
      if (h.remove) offs.push(onChildRemoved(q, s => h.remove(s.key, s.val()), h.err));
      return () => offs.forEach(f => f());
    },
    get: p => get(R(p)).then(s => s.val()),
    set: (p, v) => set(R(p), v),
    update: (p, v) => update(R(p), v),
    remove: p => remove(R(p)),
    key: p => push(R(p)).key,
    connected: cb => onValue(R('.info/connected'), s => cb(!!s.val())),
    onDisconnect: (p, v) => v === undefined ? onDisconnect(R(p)).remove() : onDisconnect(R(p)).set(v)
  };
}
