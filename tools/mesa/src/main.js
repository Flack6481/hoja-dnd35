// Mesa virtual D&D 3.5: pantalla de inicio, sala, herramientas y paneles.
import { firebaseBackend } from './backend-firebase.js';
import { FIREBASE } from './config.js';
import { openRoom, createRoom, joinRoom, cleanCode, validCode } from './room.js';
import { createBoard, CELL } from './board.js';
import { createDice } from './dice.js';
import { compress, upload, imgURL } from './images.js';
import { MODULES, modOn } from './modules.js';
import { entitled, TIERS, UNLOCK_ALL } from './plans.js';
import { MF, loadSRD, fromSRD, fromText, cellsOf, hpOf, attacks, saves, initOf, hojaLocal } from './monsters.js';
import { $, $$, esc, ls, toast, dialog, COLORS, initials } from './ui.js';
import { createCharPanel } from './charpanel.js';

const Q = new URLSearchParams(location.search);
const be = firebaseBackend(FIREBASE, { emulator: Q.get('emu') });
let user = null;
const SIZES = [['Small / Medium', 1], ['Large', 2], ['Huge', 3], ['Gargantuan', 4], ['Colossal', 6]];
const errMsg = e => /PERMISSION_DENIED|permission/i.test(String(e && (e.code || e.message))) ? 'No tienes permiso para eso en esta mesa.' : 'Error: ' + ((e && (e.code || e.message)) || e);

/* ================= inicio ================= */
async function boot() {
  try {
    user = await be.auth.ready;
    if (!user) user = await be.auth.anon();
  } catch (e) {
    $('#start').innerHTML = `<div class="st-card"><h1>Mesa</h1><p class="err">No se pudo conectar (${esc(e.code || e.message)}). Revisa tu conexión y recarga.</p></div>`;
    $('#start').hidden = false; return;
  }
  be.auth.onUser(u => { if (u) { user = u; drawAccount() } });
  const code = cleanCode(Q.get('r'));
  if (validCode(code) && ls('mesa-name')) enter(code);
  else start(code);
}

function start(code = '') {
  document.body.dataset.view = 'start';
  const S = $('#start'); S.hidden = false; $('#room').hidden = true;
  S.innerHTML = `<div class="st-card">
   <a class="st-back" href="../#inicio" title="Volver a tu hoja de personaje">‹ Sheet</a>
   <h1><span>Mesa</span></h1><p class="sub">Virtual tabletop · D&amp;D 3.5</p>
   <label class="fld"><span>Your name</span><input id="nm" maxlength="40" autocomplete="nickname" value="${esc(ls('mesa-name') || user.name || '')}" placeholder="Cómo te verán los demás"></label>
   <div class="st-row">
    <form class="st-box" id="fj"><h3>Join a table</h3><p>Escribe el código que te dio el DM.</p>
     <input id="cd" maxlength="6" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="ABC123" value="${esc(code)}" aria-label="Código de la mesa"><button class="btn pri" type="submit">Join</button></form>
    <form class="st-box" id="fc"><h3>Create a table</h3><p>Serás el DM: controlas el mapa y los tokens.</p>
     <input id="tn" maxlength="60" placeholder="Nombre de la mesa" aria-label="Nombre de la mesa"><button class="btn" type="submit">Create</button></form>
   </div>
   <div id="mine"></div>
   <div id="acct"></div></div>`;
  const nm = $('#nm');
  const needName = () => { const n = nm.value.trim(); if (!n) { nm.focus(); nm.classList.add('bad'); toast('Primero escribe tu nombre'); return null } ls('mesa-name', n); be.auth.setName(n).catch(() => { }); return n };
  $('#cd').addEventListener('input', e => { e.target.value = cleanCode(e.target.value) });
  $('#fj').onsubmit = e => { e.preventDefault(); if (!needName()) return; const c = cleanCode($('#cd').value); if (!validCode(c)) { toast('El código tiene 6 letras y números'); $('#cd').focus(); return } enter(c) };
  $('#fc').onsubmit = async e => {
    e.preventDefault(); const n = needName(); if (!n) return;
    const b = e.submitter || $('#fc button'); b.disabled = true;
    try { const c = await createRoom(be, user, $('#tn').value.trim() || 'Mesa de ' + n); enter(c) }
    catch (er) { toast(errMsg(er)); b.disabled = false }
  };
  if (!code) nm.value ? $('#cd').focus() : nm.focus(); else if (!nm.value) nm.focus();
  drawAccount(); drawMine();
}
async function drawMine() {
  const el = $('#mine'); if (!el) return;
  const r = await be.get('users/' + user.uid + '/rooms').catch(() => null);
  if (!r || !$('#mine')) { el.innerHTML = ''; return }
  const a = Object.entries(r).sort((x, y) => (y[1].ts || 0) - (x[1].ts || 0)).slice(0, 12);
  el.innerHTML = `<h3>Your tables</h3><ul>${a.map(([c, v]) => `<li><button type="button" data-c="${esc(c)}"><b>${esc(v.name || c)}</b><span>${esc(c)}${v.dm ? ' · DM' : ''}</span></button></li>`).join('')}</ul>`;
  el.onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; const n = $('#nm').value.trim(); if (!n) { toast('Primero escribe tu nombre'); $('#nm').focus(); return } ls('mesa-name', n); enter(b.dataset.c) };
}
function drawAccount() {
  const el = $('#acct'); if (!el || !user) return;
  el.innerHTML = user.anon
    ? `<p>Entraste como invitado. <button class="lnk" id="gg" type="button">Sign in with Google</button><br><small>Con Google recuperas tus mesas en cualquier dispositivo. Para el DM es lo recomendado.</small></p>`
    : `<p>${esc(user.email || user.name)} · <button class="lnk" id="so" type="button">Sign out</button></p>`;
  const gg = $('#gg'); if (gg) gg.onclick = () => be.auth.google().then(u => { user = u; toast('Listo, entraste con Google'); drawAccount(); drawMine() }).catch(e => toast(/popup-closed|cancelled/.test(e.code || '') ? 'Se cerró la ventana de Google' : errMsg(e)));
  const so = $('#so'); if (so) so.onclick = async () => { await be.auth.signOut(); user = await be.auth.anon(); drawAccount(); drawMine() };
}

/* ================= sala ================= */
async function enter(code) {
  const name = ls('mesa-name') || 'Jugador';
  let color = ls('mesa-color'); if (!color) { color = COLORS[Math.floor(Math.random() * COLORS.length)]; ls('mesa-color', color) }
  let meta;
  try { meta = await joinRoom(be, user, code, { name, color }) }
  catch (e) { toast(errMsg(e)); start(code); return }
  if (!meta) { toast('No existe una mesa con el código ' + code); start(code); return }
  history.replaceState(null, '', '?r=' + code + (Q.get('emu') ? '&emu=' + Q.get('emu') : ''));
  document.body.dataset.view = 'room';
  $('#start').hidden = true; $('#room').hidden = false;
  runRoom(openRoom(be, code), meta, { name, color });
}

function runRoom(room, meta, me0) {
  // Las suscripciones se activan al final, cuando todo está definido (Firebase puede responder al instante desde su caché).
  const later = [], R0 = room;
  room = { ...room, on: (...x) => { later.push(() => R0.on(...x)); return () => { } }, onChild: (...x) => { later.push(() => R0.onChild(...x)); return () => { } } };
  const uid = user.uid;
  const st = { sheets: {}, meta, members: {}, presence: {}, mods: {}, scene: null, tool: 'select', pub: {}, dmt: {}, scenes: {}, folders: {}, chars: {}, pubScene: null, viewSid: null, view: {}, me: { ...me0 } };
  const isDM = () => st.meta && st.meta.dm === uid;
  const plan = () => (st.meta && st.meta.plan) || 'free';
  const mod = id => modOn(st.mods, id, plan());
  document.body.classList.toggle('dm', isDM());
  $('#rname').textContent = meta.name || 'Mesa';
  $('#rcode').textContent = room.code;
  $('#rrole').textContent = isDM() ? 'DM' : 'Player';

  /* ---- tablero ---- */
  const board = createBoard($('#board'), {
    mod,
    canMove: t => isDM() || (t && t.owner === uid),
    saveToken: (id, patch) => saveTok(id, patch),
    saveMap: m => { if (isDM()) sceneSet('map', m) },
    onDragMove: d => sendDrag(d),
    hasCam: () => !!ls('mesa-cam-' + room.code),
    saveCam: c => { if (!following()) ls('mesa-cam-' + room.code, JSON.stringify(c)) },
    onSelect: (id, t) => tokBar(id, t),
    onMapScale: s => syncScaleUI(s),
    onMapLoaded: () => syncMapPanel(),
    onCalib: on => { const b = $('#mcal'); if (b) b.classList.toggle('on', on) },
    isDM,
    uid: () => uid,
    vision: () => { if (!mod('vision')) return null; const v = st.scene && st.scene.vis; return v && v.on ? { r: v.r ?? 60, sh: !!v.sh } : null },
    hpView: t => !mod('hp') ? 'none' : (isDM() || t.owner === uid) ? 'num' : (t.hpv || (t.owner ? 'bar' : 'none')),
    locked: () => !isDM() && following(),
    addFog: op => addFog(op),
    onPing: w => ping(w),
    onMeasure: m => sendMeas(m),
    onCam: () => sendView()
  });
  try { const c = JSON.parse(ls('mesa-cam-' + room.code) || 'null'); if (c && c.z) setTimeout(() => board.setCam(c), 0) } catch (e) { }
  const imgU = h => imgURL(room, h);

  /* ---- suscripciones ---- */
  room.on('meta', m => { if (!m) return; st.meta = m; $('#rname').textContent = m.name || 'Mesa'; document.body.classList.toggle('dm', isDM()) });
  room.on('members', m => { st.members = m || {}; drawPeople() }, e => console.warn(e));
  room.on('presence', p => { st.presence = p || {}; drawPeople() }, () => { });
  room.presence(uid);
  room.on('mods', m => { st.mods = m || {}; applyMods() });
  /* ---- escenas: el DM puede mirar (preparar) una escena mientras los jugadores siguen en la activa ---- */
  const active = () => st.meta && st.meta.scene;
  const viewSid = () => isDM() ? (st.viewSid && st.scenes[st.viewSid] ? st.viewSid : active()) : active();
  const viewScene = () => { if (!isDM()) return st.pubScene; const id = viewSid(); return id && st.scenes[id] ? { ...st.scenes[id], id } : null };
  const previewing = () => isDM() && !!viewSid() && viewSid() !== active();
  let lastPubId;
  function showScene() {
    const sc = viewScene();
    st.scene = sc;
    board.setScene(sc, imgU);
    board.setFog(sc && sc.fog);
    drawFogBar();
    syncMapPanel(); drawScenes(); drawPreviewBar(); render();
    $('#empty').hidden = !!(sc && sc.img) || !isDM();
  }
  room.on('pub/scene', sc => {
    if (!isDM() && sc && lastPubId && sc.id !== lastPubId) toast('El DM los llevó a: ' + (sc.name || 'otra escena'), 3500);
    lastPubId = sc && sc.id; st.pubScene = sc; if (!isDM()) showScene();
  });
  if (isDM()) room.on('scenes', v => { st.scenes = v || {}; showScene() });
  if (isDM()) room.on('dm/folders', v => { st.folders = v || {}; drawScenes() });
  let lastActive = active();
  room.on('meta/scene', () => { if (isDM() && active() !== lastActive) { if (st.viewSid === active()) st.viewSid = null; lastActive = active(); showScene() } });
  function sceneSet(sub, v) {
    const sid = viewSid(); if (!sid) return Promise.resolve();
    const u = { ['scenes/' + sid + '/' + sub]: v };
    if (sid === active()) u['pub/scene/' + sub] = v;
    return room.multi(u).catch(e => toast(errMsg(e)));
  }
  async function newScene(name, fo) {
    const sid = room.key('scenes');
    const sc = { name, grid: { op: .35, w: 1, c: '#000000' }, created: Date.now() };
    if (fo) sc.fo = fo;
    const u = { ['scenes/' + sid]: sc };
    if (!active()) { u['meta/scene'] = sid; u['pub/scene'] = { ...sc, id: sid } }
    else st.viewSid = sid;
    await room.multi(u);
    return sid;
  }
  // Dónde aparece cada jugador en una escena si el DM no eligió el lugar: en fila, al centro del mapa.
  function spawnFor(id, sid) {
    const sc = st.scenes[sid] || {}, m = sc.map || { x: 0, y: 0, s: 1 }, im = sc.img || {};
    const cx = Math.floor((m.x + (im.w || 0) * m.s / 2) / CELL), cy = Math.floor((m.y + (im.ht || 0) * m.s / 2) / CELL);
    const ids = Object.keys(st.pub).filter(k => st.pub[k].owner).sort(), i = Math.max(0, ids.indexOf(id));
    return { x: cx - 1 + (i % 4), y: cy + Math.floor(i / 4) };
  }
  // Llevar a los jugadores a otra escena: un solo cambio atómico para que nadie vea un estado a medias.
  async function goLive(B) {
    const A = active(), sc = st.scenes[B]; if (!sc || B === A) return;
    const u = { 'meta/scene': B, 'pub/scene': { id: B, name: sc.name || '', img: sc.img || null, map: sc.map || null, grid: sc.grid || null } };
    for (const [id, t] of Object.entries(st.pub)) {
      if (t.owner) { const p = (sc.start && sc.start[id]) || spawnFor(id, B); u['pub/tokens/' + id + '/x'] = p.x; u['pub/tokens/' + id + '/y'] = p.y }
      else { u['pub/tokens/' + id] = null; u['dm/tokens/' + id] = { ...t, s: t.s || A || null } }
    }
    for (const [id, t] of Object.entries(st.dmt)) if (t.s === B && !t.hid) { u['dm/tokens/' + id] = null; u['pub/tokens/' + id] = t }
    st.viewSid = null;
    try { await room.multi(u); toast('Los jugadores ahora están en: ' + (sc.name || 'la escena')) } catch (e) { toast(errMsg(e)) }
  }

  /* ---- tokens: lo que se ve depende de la escena que se mira ---- */
  const imgC = {};
  const urlOf = h => { if (!h) return ''; if (imgC[h] !== undefined) return imgC[h]; imgC[h] = ''; imgU(h).then(u => { imgC[h] = u; render(); drawScenes() }).catch(() => { }); return '' };
  function desired() {
    const out = {}, vs = viewSid(), pv = previewing();
    for (const [id, t] of Object.entries(st.pub)) {
      if (!pv) out[id] = { t, loc: 'pub' };
      else if (t.owner) { const sc = st.scenes[vs] || {}, p = (sc.start && sc.start[id]) || spawnFor(id, vs); out[id] = { t: { ...t, x: p.x, y: p.y, ghost: true }, loc: 'start' } }
    }
    if (isDM()) for (const [id, t] of Object.entries(st.dmt)) if (t.s === vs && (pv || t.hid)) out[id] = { t, loc: 'dm' };
    return out;
  }
  function render() {
    const d = desired(); st.view = d;
    board.ids().forEach(id => { if (!d[id]) board.removeTok(id) });
    for (const [id, o] of Object.entries(d)) board.upsertTok(id, { ...o.t, imgUrl: urlOf(o.t.img) });
    drawMyTokBtn();
    if (board.S.sel && d[board.S.sel]) tokBar(board.S.sel, d[board.S.sel].t);
    const vh = $('#vhint'); if (vh) vh.hidden = !(!isDM() && mod('vision') && st.scene && st.scene.vis && st.scene.vis.on && !previewing() && !myTokId());
    if (mod('hoja')) { chp.syncHp(); chp.publish(); if (CHP.classList.contains('on')) chp.draw() }
  }
  const tok = id => st.view[id] && st.view[id].t;
  const pathOf = id => (st.view[id] && st.view[id].loc === 'dm' ? 'dm/tokens/' : 'pub/tokens/') + id;
  function saveTok(id, patch) {
    const l = st.view[id] && st.view[id].loc;
    const p = l === 'start' ? room.update('scenes/' + viewSid() + '/start/' + id, patch) : room.update(pathOf(id), patch);
    return p.catch(e => toast(errMsg(e)));
  }
  room.on('pub/tokens', v => { st.pub = v || {}; render() });
  room.on('pub/chars', v => { st.chars = v || {}; if (board.S.sel && st.view[board.S.sel]) tokBar(board.S.sel, st.view[board.S.sel].t) });
  if (isDM()) room.on('dm/tokens', v => { st.dmt = v || {}; render() });
  if (isDM()) room.on('dm/sheets', v => { st.sheets = v || {}; drawSheet() });

  /* ---- flecha de movimiento en vivo para todos ---- */
  let lastDrag = '';
  function sendDrag(d) {
    if (!d || !d.moved || previewing() || (isDM() && st.hidden) || !(st.view[d.id] && st.view[d.id].loc === 'pub')) { if (lastDrag) { lastDrag = ''; room.remove('pub/drag/' + uid).catch(() => { }) } return }
    const k = d.id + ':' + d.tgt.x + ',' + d.tgt.y; if (k === lastDrag) return; lastDrag = k;
    room.set('pub/drag/' + uid, { t: d.id, x: d.tgt.x, y: d.tgt.y }).catch(() => { });
  }
  be.onDisconnect('rooms/' + room.code + '/pub/drag/' + uid).catch(() => { });
  const remote = { d: {}, m: {} };
  const pushRemote = () => board.setRemote(previewing() ? {} : remote);
  room.on('pub/drag', v => { remote.d = { ...(v || {}) }; delete remote.d[uid]; pushRemote() }, () => { });
  room.on('pub/meas', v => { remote.m = { ...(v || {}) }; delete remote.m[uid]; pushRemote() }, () => { });
  be.onDisconnect('rooms/' + room.code + '/pub/meas/' + uid).catch(() => { });
  /* ---- regla compartida ---- */
  let lastMeas = '', measT = 0;
  function sendMeas(m) {
    if (!m || previewing() || (isDM() && st.hidden)) { if (lastMeas) { lastMeas = ''; room.remove('pub/meas/' + uid).catch(() => { }) } return }
    const v = { a: { x: Math.round(m.a.x), y: Math.round(m.a.y) }, b: { x: Math.round(m.b.x), y: Math.round(m.b.y) }, free: !!m.free };
    const k = JSON.stringify(v); if (k === lastMeas) return; lastMeas = k;
    clearTimeout(measT); measT = setTimeout(() => room.set('pub/meas/' + uid, v).catch(() => { }), 60);
  }
  /* ---- marcas (ping) ---- */
  const t0 = room.now();
  function ping(w) {
    const p = { x: Math.round(w.x), y: Math.round(w.y), c: st.me.color || '#c9a0ff', u: uid, ts: room.TS };
    board.ping(p.x, p.y, p.c);
    if (!mod('ping') || previewing() || (isDM() && st.hidden)) return;
    const k = room.key('pub/pings'); seenPing.add(k); room.set('pub/pings/' + k, p).catch(() => { });
  }
  const seenPing = new Set();
  room.onChild('pub/pings', { add: (k, p) => { if (seenPing.has(k) || !p || (p.ts || 0) < t0 - 2000 || previewing()) return; seenPing.add(k); board.ping(p.x, p.y, p.c) } }, { last: 5 });
  /* ---- vista DM: los jugadores siguen la cámara del DM ---- */
  let viewT = 0, pv0 = null, savedCam = null;
  const following = () => !!(pv0 && pv0.on && mod('dmview'));
  function sendView() {
    if (!isDM() || !st.dmView || previewing()) return;
    clearTimeout(viewT); viewT = setTimeout(() => room.set('pub/view', { on: true, ...board.viewRect() }).catch(() => { }), 90);
  }
  function setDmView(on) {
    st.dmView = !!on; const b = $('#dmv'); b.classList.toggle('on', st.dmView); b.setAttribute('aria-pressed', st.dmView);
    if (st.dmView) { room.set('pub/view', { on: true, ...board.viewRect() }).catch(e => toast(errMsg(e))); toast('Vista DM: los jugadores ven lo que tú encuadras') }
    else { room.set('pub/view', { on: false }).catch(() => { }); toast('Vista DM apagada: cada jugador vuelve a su vista libre') }
  }
  $('#dmv').onclick = () => setDmView(!st.dmView);
  room.on('pub/view', v => {
    const was = following(); pv0 = v;
    if (isDM()) { if (v && v.on && !st.dmView) { st.dmView = true; $('#dmv').classList.add('on') } return }
    if (following()) { if (!was) { savedCam = board.cam(); toast('El DM está mostrando su vista') } board.follow(v) }
    else if (was && savedCam) { board.setCam(savedCam); savedCam = null }
    $('#follow').hidden = !following();
  });
  /* ---- Público / Oculto: todo lo que hace el DM ---- */
  function setHidden(v) {
    st.hidden = !!v; document.body.classList.toggle('dmhid', st.hidden);
    const b = $('#vis'); b.classList.toggle('on', st.hidden); b.setAttribute('aria-pressed', st.hidden);
    b.querySelector('span').textContent = st.hidden ? 'Hidden' : 'Public';
    b.title = st.hidden ? 'Modo oculto: lo que haces (tokens nuevos, tiradas, regla, marcas) solo lo ves tú. H para cambiar.' : 'Modo público: los jugadores ven lo que haces. H para cambiar.';
    setHid(st.hidden);
    if (st.hidden) { sendMeas(null); sendDrag(null) }
  }
  $('#vis').onclick = () => { setHidden(!st.hidden); toast(st.hidden ? 'Oculto: solo tú ves lo que haces' : 'Público: los jugadores ven lo que haces') };
  /* ---- niebla (DM) ---- */
  function addFog(op) { const k = room.key('scenes'); const sc = viewScene(); if (!sc) return; if (!(sc.fog && sc.fog.on)) sceneSet('fog/on', true); sceneSet('fog/ops/' + k, op) }
  function drawFogBar() {
    const F = $('#fogbar'); if (!isDM()) return;
    const on = st.tool === 'fog'; F.classList.toggle('on', on); if (!on) return;
    const sc = viewScene() || {}, fog = sc.fog || {}, m = board.S.fogMode;
    F.innerHTML = `<div class="seg"><button type="button" data-f="t:r" class="${m.t === 'r' ? 'on' : ''}" title="Destapar: los jugadores ven esa zona">Reveal</button><button type="button" data-f="t:h" class="${m.t === 'h' ? 'on' : ''}" title="Tapar esa zona">Hide</button></div>
      <div class="seg"><button type="button" data-f="k:rect" class="${m.k === 'rect' ? 'on' : ''}" title="Rectángulo, ajustado a las casillas (Mayús: libre)">▭</button><button type="button" data-f="k:free" class="${m.k === 'free' ? 'on' : ''}" title="A mano alzada">✎</button></div>
      <label class="tg" title="Encender o apagar la niebla en esta escena"><input type="checkbox" id="fon" ${fog.on ? 'checked' : ''}><span>Fog</span></label>
      <button type="button" class="btn sm" data-f="undo" title="Deshacer el último cambio">Undo</button><button type="button" class="btn sm" data-f="cover" title="Tapar todo el mapa">Cover all</button>`;
  }
  $('#fogbar').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const f = b.dataset.f;
    if (f === 'undo') { const ops = (viewScene() || {}).fog?.ops || {}; const k = Object.keys(ops).sort().pop(); if (k) sceneSet('fog/ops/' + k, null) }
    else if (f === 'cover') { sceneSet('fog', { on: true, ops: null }); toast('Mapa tapado. Destapa zonas con Reveal.') }
    else if (f) { const [a, v] = f.split(':'); board.fogMode({ [a]: v }); drawFogBar() }
  });
  $('#fogbar').addEventListener('change', e => { if (e.target.id === 'fon') sceneSet('fog/on', e.target.checked) });


  /* ---- dados ---- */
  const dice = createDice({
    room, me: { uid }, mod,
    who: () => ({ n: st.me.name, c: st.me.color }),
    isDM, hidden: () => isDM() && st.hiddenRoll,
    area: () => { const r = board.rect(); return { x0: r.left + r.width * .22, x1: r.left + r.width * .78, y0: r.top + r.height * .3, y1: r.top + r.height * .7 } },
    from: u => { const id = Object.keys(st.view).find(k => st.view[k].loc !== 'start' && st.view[k].t.owner === u); const p = id && board.tokScreen(id); if (!p) return null; const r = board.rect(); const x = r.left + p.x, y = r.top + p.y; return x > r.left && x < r.right && y > r.top && y < r.bottom ? { x, y } : null }
  });
  window.mesaRoll = dice.roll;

  /* ---- panel lateral con la hoja del jugador ---- */
  const CHP = $('#chpanel');
  const chp = createCharPanel({
    el: CHP, code: room.code, roll: s => dice.roll(s), isDM,
    myTok: () => myTokId(), tok: id => st.pub[id],
    saveHp: (id, hp) => saveTok(id, { hp }), close: () => closeChar(),
    publish: v => room.set('pub/chars/' + uid, v ? { ...v, ts: Date.now() } : null).catch(() => { })
  });
  function toggleChar(force) {
    const on = force ?? !CHP.classList.contains('on');
    if (on) { toggleMapPanel(false); if (SP.classList.contains('on')) toggleScenes(false); closeSheet(); chp.refresh() }
    CHP.classList.toggle('on', on); $('#tools [data-a=char]').classList.toggle('on', on);
    if (on) chp.draw();
  }
  function closeChar() { if (CHP.classList.contains('on')) toggleChar(false) }
  const HR = $('#dhid');
  const setHid = v => { st.hiddenRoll = !!v; HR.classList.toggle('on', st.hiddenRoll); HR.textContent = st.hiddenRoll ? 'Hidden' : 'Public'; HR.title = st.hiddenRoll ? 'Tus tiradas solo las ves tú. Toca para hacerlas públicas.' : 'Todos ven tus tiradas. Toca para ocultarlas.' };
  setHid(false); HR.onclick = () => $('#vis').click();

  /* ---- barra superior ---- */
  $('#back').onclick = () => { location.href = location.pathname + (Q.get('emu') ? '?emu=' + Q.get('emu') : '') };
  $('#rcode').onclick = async () => {
    const url = location.origin + location.pathname + '?r=' + room.code;
    try { await navigator.clipboard.writeText(url); toast('Link de invitación copiado. Envíaselo a tus jugadores.') }
    catch (e) { dialog('Invite', `<p>Comparte este link o el código <b>${room.code}</b>:</p><input class="cp" readonly value="${esc(url)}">`) }
  };
  function drawPeople() {
    const all = { ...st.members };
    const online = id => !!st.presence[id];
    const ids = Object.keys(all).sort((a, b) => (b === st.meta.dm) - (a === st.meta.dm) || (online(b) - online(a)));
    $('#people').innerHTML = ids.map(id => { const m = all[id]; return `<span class="av${online(id) ? ' on' : ''}${id === st.meta.dm ? ' dmav' : ''}" style="--c:${esc(m.color || '#c9a0ff')}" title="${esc(m.name)}${id === st.meta.dm ? ' (DM)' : ''}${online(id) ? '' : ' · desconectado'}">${esc(initials(m.name))}</span>` }).join('');
    if (all[uid]) st.me = { ...st.me, ...all[uid] };
  }

  /* ---- herramientas ---- */
  const setTool = t => { st.tool = t; board.setTool(t); $$('#tools [data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t)) };
  $('#tools').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tool) { setTool(st.tool === b.dataset.tool && b.dataset.tool !== 'select' ? 'select' : b.dataset.tool); drawFogBar() }
    else if (b.dataset.a === 'fit') board.fitMap();
    else if (b.dataset.a === 'map') toggleMapPanel();
    else if (b.dataset.a === 'scenes') toggleScenes();
    else if (b.dataset.a === 'tok') isDM() ? tokDialog(null) : myToken();
    else if (b.dataset.a === 'mods') modsDialog();
    else if (b.dataset.a === 'mon') monsterDialog();
    else if (b.dataset.a === 'char') toggleChar();
  };
  addEventListener('keydown', e => {
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'm' || e.key === 'M') setTool(st.tool === 'measure' ? 'select' : 'measure');
    else if ((e.key === 'h' || e.key === 'H') && isDM()) $('#vis').click();
    else if (e.key === 'p' || e.key === 'P') setTool(st.tool === 'ping' ? 'select' : 'ping');
    else if (e.key === 'v' || e.key === 'V' || e.key === 'Escape') { setTool('select'); board.select(null); drawFogBar() }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && board.S.sel) delTok(board.S.sel);
    else if (e.key === 'f' || e.key === 'F') board.fitMap();
  });
  function applyMods() {
    $('#tools [data-tool=measure]').hidden = !mod('ruler');
    $('#tools [data-tool=fog]').hidden = !mod('fog');
    $('#tools [data-tool=ping]').hidden = !mod('ping');
    $('#dmv').hidden = !mod('dmview');
    $('#tools [data-a=mon]').hidden = !mod('monsters');
    $('#tools [data-a=char]').hidden = !mod('hoja'); if (!mod('hoja')) closeChar();
    if ((!mod('ruler') && st.tool === 'measure') || (!mod('fog') && st.tool === 'fog') || (!mod('ping') && st.tool === 'ping')) setTool('select');
    if (!mod('dmview') && st.dmView) setDmView(false);
    board.setFog(st.scene && st.scene.fog); drawFogBar(); render();
  }
  applyMods(); setTool('select'); setHidden(false);

  /* ---- mi token (jugador) ---- */
  function myTokId() { return Object.keys(st.pub).find(k => st.pub[k].owner === uid) }
  function drawMyTokBtn() {
    const b = $('#tools [data-a=tok]');
    if (isDM()) { b.title = 'Añadir un token'; b.querySelector('span').textContent = 'Token'; b.classList.remove('hint'); return }
    const has = !!myTokId();
    b.querySelector('span').textContent = has ? 'My token' : 'Place token';
    b.title = has ? 'Editar tu token' : 'Pon tu token en el mapa';
    b.classList.toggle('hint', !has);
  }
  function myToken() {
    const id = myTokId();
    if (id) { tokDialog(id); return }
    const c = board.centerWorld();
    const t = { name: st.me.name, color: st.me.color, size: 1, owner: uid, x: Math.floor(c.x / CELL), y: Math.floor(c.y / CELL) };
    const ch = mod('hoja') && chp.current(); if (ch) { t.name = ch.n || t.name; if (chp.linked() && ch.hp && ch.hp.m) t.hp = { c: ch.hp.c, m: ch.hp.m } }
    const k = room.key('pub/tokens');
    room.set('pub/tokens/' + k, t).then(() => toast('Token puesto. Arrástralo para moverlo; tócalo para editarlo.')).catch(e => toast(errMsg(e)));
  }
  drawMyTokBtn();

  /* ---- barra del token seleccionado ---- */
  function tokBar(id, t) {
    const B = $('#tokbar');
    if (!id || !t) { B.classList.remove('on'); return }
    if (B.contains(document.activeElement) && B.dataset.id === id && document.activeElement.tagName === 'INPUT') return; // no borrar lo que estás escribiendo
    B.dataset.id = id;
    const can = isDM() || t.owner === uid, loc = st.view[id] && st.view[id].loc;
    const owner = t.owner && st.members[t.owner], hp = t.hp || {};
    const hvis = t.hpv || (t.owner ? 'bar' : 'none');
    const visBtn = isDM() && !t.owner && !previewing() ? `<button type="button" class="btn sm${loc === 'dm' ? ' hidb' : ''}" data-a="vis" title="${loc === 'dm' ? 'Oculto: los jugadores no lo ven. Toca para mostrarlo.' : 'Visible para todos. Toca para ocultarlo.'}">${loc === 'dm' ? 'Hidden' : 'Visible'}</button>` : '';
    const hpUI = can && mod('hp') ? `<span class="tb-hp" title="Vida: puedes escribir -7 o +5 para restar o sumar"><b>HP</b><input data-h="c" inputmode="numeric" value="${hp.c ?? ''}" placeholder="—" aria-label="Vida actual"><i>/</i><input data-h="m" inputmode="numeric" value="${hp.m ?? ''}" placeholder="max" aria-label="Vida máxima">
      <select data-h="v" title="Qué ven los demás de esta barra" aria-label="Qué ven los demás"><option value="bar"${hvis === 'bar' ? ' selected' : ''}>Bar</option><option value="num"${hvis === 'num' ? ' selected' : ''}>Bar + numbers</option><option value="none"${hvis === 'none' ? ' selected' : ''}>Hidden</option></select></span>` : '';
    const vrUI = isDM() && t.owner && mod('vision') && st.scene && st.scene.vis && st.scene.vis.on ? `<label class="tb-vr" title="Radio de visión de este token en pies (vacío: el de la escena)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.6"/></svg><input data-h="vr" type="number" min="0" max="500" step="5" value="${t.vr ?? ''}" placeholder="${st.scene.vis.r ?? 60}" aria-label="Radio de visión en pies"><em>ft</em></label>` : '';
    const ch = t.owner && mod('hoja') && (isDM() || t.owner === uid) ? st.chars[t.owner] : null;
    const chUI = !t.owner || !mod('hoja') || !(isDM() || t.owner === uid) ? '' : ch ? `<span class="tb-ch" title="Enlazado a la hoja de ${esc(ch.n)}${ch.cls ? ' (' + esc(ch.cls) + ')' : ''}: la vida se actualiza sola cuando cambia en su hoja."><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg><b>AC ${ch.ac}</b><small>T ${ch.touch} · FF ${ch.flat} · Init ${ch.init < 0 ? '−' + -ch.init : '+' + ch.init}</small></span>` : `<span class="tb-ch off" title="${isDM() ? 'Ese jugador aún no abre su hoja en el navegador donde juega, o apagó el enlace.' : 'Abre el panel Character para enlazar tu hoja.'}">Sin hoja</span>`;
    const opUI = isDM() ? `<label class="tb-op" title="Opacidad para los jugadores"><span>Opacity</span><input type="range" min="0" max="100" step="5" value="${t.op ?? 100}" data-h="op"><output>${t.op ?? 100}%</output></label>` : '';
    B.innerHTML = `<span class="tb-n" style="--c:${esc(t.color || '#c9a0ff')}"><i></i>${esc(t.name || 'Token')}${owner && t.owner !== uid ? `<small>${esc(owner.name)}</small>` : ''}</span>${visBtn}${chUI}${hpUI}${vrUI}${opUI}${isDM() && !t.owner ? `<button type="button" class="btn sm${st.sheets[id] ? ' pri' : ''}" data-a="sheet" title="Ficha de esta criatura (solo la ves tú)">Sheet</button>` : ''}${can ? `<button type="button" class="btn sm" data-a="edit">Edit</button><button type="button" class="btn sm danger" data-a="del" title="Quitar este token">Remove</button>` : ''}`;
    B.classList.add('on');
    B.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.a === 'edit') tokDialog(id); else if (b.dataset.a === 'sheet') openSheet(id); else if (b.dataset.a === 'vis') toggleVis(id); else delTok(id) };
    B.onchange = e => {
      const h = e.target.dataset.h; if (!h) return; const cur = tok(id) || {}, hp0 = { ...(cur.hp || {}) };
      if (h === 'c' || h === 'm') {
        const raw = e.target.value.trim(); let v;
        if (/^[+-]\d+$/.test(raw) && h === 'c') v = (hp0.c ?? hp0.m ?? 0) + parseInt(raw, 10); else v = raw === '' ? null : parseInt(raw, 10);
        if (v != null && isNaN(v)) return;
        hp0[h] = v; if (h === 'm' && hp0.c == null) hp0.c = v;
        e.target.blur(); saveTok(id, { hp: hp0 });
      } else if (h === 'v') saveTok(id, { hpv: e.target.value });
      else if (h === 'op') saveTok(id, { op: +e.target.value });
      else if (h === 'vr') { const r = e.target.value.trim(); saveTok(id, { vr: r === '' ? null : Math.max(0, Math.min(500, Math.round(+r) || 0)) }) }
    };
    B.oninput = e => { if (e.target.dataset.h === 'op') e.target.nextElementSibling.textContent = e.target.value + '%' };
  }
  // El DM pone (o trae al centro) los tokens de los jugadores, enlazados a su hoja si la tienen abierta.
  async function placePlayers(uids, bring) {
    if (!isDM() || !uids.length) return;
    const c = board.centerWorld(), cx = Math.floor(c.x / CELL), cy = Math.floor(c.y / CELL), u = {}, pv = previewing();
    uids.forEach((k, i) => {
      const pos = { x: cx - Math.floor(Math.min(uids.length, 4) / 2) + (i % 4), y: cy + Math.floor(i / 4) };
      const have = Object.keys(st.pub).find(x => st.pub[x].owner === k);
      if (have) { if (pv) u['scenes/' + viewSid() + '/start/' + have] = pos; else { u['pub/tokens/' + have + '/x'] = pos.x; u['pub/tokens/' + have + '/y'] = pos.y } return }
      const m = st.members[k] || {}, ch = st.chars[k], key = room.key('pub/tokens');
      const t = { name: (ch && ch.n) || m.name || 'Player', color: m.color || COLORS[0], size: 1, owner: k };
      if (ch && ch.hp && ch.hp.m) t.hp = { c: ch.hp.c, m: ch.hp.m };
      if (pv) { u['pub/tokens/' + key] = { ...t, ...spawnFor(key, active()) }; u['scenes/' + viewSid() + '/start/' + key] = pos }
      else u['pub/tokens/' + key] = { ...t, ...pos };
    });
    try { await room.multi(u); toast(bring ? 'Ese jugador ya tenía token: lo traje aquí' : uids.length > 1 ? uids.length + ' jugadores en el mapa' : 'Jugador en el mapa') } catch (e) { toast(errMsg(e)) }
  }
  function toggleVis(id) {
    const v = st.view[id]; if (!v || !isDM()) return; const t = v.t;
    const u = v.loc === 'dm' ? { ['dm/tokens/' + id]: null, ['pub/tokens/' + id]: { ...t, hid: null, s: active() || null } }
      : { ['pub/tokens/' + id]: null, ['dm/tokens/' + id]: { ...t, hid: 1, s: active() || null } };
    room.multi(u).then(() => toast(v.loc === 'dm' ? 'Ahora los jugadores lo ven' : 'Oculto para los jugadores')).catch(e => toast(errMsg(e)));
  }
  function delTok(id) {
    const t = tok(id); if (!t || !(isDM() || t.owner === uid)) return;
    const b = $('#tokbar [data-a=del]');
    if (b && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Sure?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Remove' } }, 2500); return }
    room.multi({ [pathOf(id)]: null, ...(isDM() && st.sheets[id] ? { ['dm/sheets/' + id]: null } : {}) }).catch(e => toast(errMsg(e)));
    board.select(null); if (sheetId === id) closeSheet();
  }

  /* ---- crear / editar token ---- */
  function tokDialog(id) {
    const t = id ? (tok(id) || st.pub[id]) : { name: '', color: COLORS[1], size: 1, owner: '' };
    const mem = Object.entries(st.members).filter(([k]) => k !== st.meta.dm);
    let img = t.img || '', pick = t.color || COLORS[0];
    const hasTok = k => Object.values(st.pub).some(x => x.owner === k);
    const noTok = mem.filter(([k]) => !hasTok(k));
    const w = dialog(id ? 'Edit token' : 'New token', `
      ${isDM() && !id && mem.length ? `<section class="plq"><h4>Players</h4>${noTok.length ? `<div class="chips">${noTok.map(([k, m]) => `<button type="button" class="rl" data-pq="${esc(k)}" style="--c:${esc(m.color || '#c9a0ff')}"><i></i>${esc((st.chars[k] && st.chars[k].n) || m.name)}</button>`).join('')}${noTok.length > 1 ? '<button type="button" class="rl all" data-pq="*">All</button>' : ''}</div>
        <p class="help">Pone el token del jugador al centro, con el nombre y la vida de su hoja si la tiene enlazada.</p>` : '<p class="help">Todos los jugadores ya tienen su token.</p>'}</section>` : ''}
      <div class="tkd"><button type="button" class="tk-pic" title="Imagen del token: toca para elegir, o pega/arrastra una imagen" style="--c:${esc(pick)}"><span>${esc(initials(t.name))}</span></button>
      <div class="tkd-f"><label class="fld"><span>Name</span><input id="tk-n" maxlength="40" value="${esc(t.name)}"></label>
      <div class="sw-row" role="radiogroup" aria-label="Color">${COLORS.map(c => `<button type="button" class="swc${c === pick ? ' on' : ''}" data-c="${c}" style="--c:${c}" aria-label="Color ${c}"></button>`).join('')}</div></div></div>
      ${isDM() ? `<div class="row2"><label class="fld"><span>Size</span><select id="tk-s">${SIZES.map(([n, v]) => `<option value="${v}"${(t.size || 1) === v ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="fld"><span>Owner</span><select id="tk-o"><option value="">— DM —</option>${mem.map(([k, m]) => `<option value="${esc(k)}"${t.owner === k ? ' selected' : ''}>${esc(m.name)}${!id && hasTok(k) ? ' (ya tiene token)' : ''}</option>`).join('')}</select></label></div>
      <p class="help">El dueño puede mover su token. Tú, como DM, puedes mover todos.</p>` : ''}
      <input type="file" id="tk-f" accept="image/*" hidden>
      <div class="dlg-a">${id ? '<button type="button" class="btn danger" id="tk-d">Remove</button>' : ''}<span></span><button type="button" class="btn pri" id="tk-ok">${id ? 'Save' : 'Add'}</button></div>`);
    w.addEventListener('click', e => { const b = e.target.closest('[data-pq]'); if (!b) return; placePlayers(b.dataset.pq === '*' ? noTok.map(([k]) => k) : [b.dataset.pq]); w.close() });
    const pic = $('.tk-pic', w), fi = $('#tk-f', w);
    const showPic = async () => { pic.style.setProperty('--c', pick); if (img) { const u = await imgU(img).catch(() => ''); if (u) pic.innerHTML = `<img src="${esc(u)}" alt="">` } else pic.innerHTML = `<span>${esc(initials($('#tk-n', w).value))}</span>` };
    showPic();
    $('#tk-n', w).oninput = () => { if (!img) showPic() };
    $('.sw-row', w).onclick = e => { const b = e.target.closest('.swc'); if (!b) return; pick = b.dataset.c; $$('.swc', w).forEach(x => x.classList.toggle('on', x === b)); showPic() };
    const useFile = async f => { if (!f || !/^image\//.test(f.type)) return; pic.classList.add('busy'); try { const { blob } = await compress(f, 'token'); img = await upload(room, blob); showPic() } catch (e) { toast(errMsg(e)) } pic.classList.remove('busy') };
    pic.onclick = () => fi.click();
    fi.onchange = () => useFile(fi.files[0]);
    w.addEventListener('paste', e => { const f = [...(e.clipboardData || {}).files || []][0]; if (f) { e.preventDefault(); useFile(f) } });
    w.addEventListener('dragover', e => e.preventDefault());
    w.addEventListener('drop', e => { e.preventDefault(); useFile(e.dataTransfer.files[0]) });
    const del = $('#tk-d', w); if (del) del.onclick = () => { if (!del.dataset.sure) { del.dataset.sure = 1; del.textContent = 'Sure?'; return } room.multi({ [pathOf(id)]: null, ...(isDM() && st.sheets[id] ? { ['dm/sheets/' + id]: null } : {}) }).catch(er => toast(errMsg(er))); board.select(null); w.close() };
    $('#tk-ok', w).onclick = async () => {
      const ow = isDM() ? $('#tk-o', w).value || null : null;
      const n = $('#tk-n', w).value.trim() || (ow && ((st.chars[ow] && st.chars[ow].n) || (st.members[ow] && st.members[ow].name))) || 'Token';
      const patch = { name: n, color: pick, img: img || null };
      if (isDM()) { patch.size = +$('#tk-s', w).value || 1; patch.owner = ow }
      // Un jugador tiene un solo token (es el que sigue al grupo y se enlaza con su hoja): si ya tiene, se trae aquí.
      if (isDM() && !id && ow && hasTok(ow)) { placePlayers([ow], true); w.close(); return }
      if (isDM() && !id && ow && st.chars[ow] && st.chars[ow].hp && st.chars[ow].hp.m) patch.hp = { c: st.chars[ow].hp.c, m: st.chars[ow].hp.m };
      try {
        const c = board.centerWorld(), pos = { x: Math.floor(c.x / CELL), y: Math.floor(c.y / CELL) };
        if (id) {
          const loc = st.view[id] && st.view[id].loc;
          if (isDM() && loc === 'dm' && patch.owner) { await room.multi({ ['dm/tokens/' + id]: null, ['pub/tokens/' + id]: { ...st.dmt[id], ...patch, s: null } }) } // ahora es de un jugador
          else if (isDM() && loc === 'pub' && !patch.owner && st.pub[id] && st.pub[id].owner) await room.update('pub/tokens/' + id, { ...patch, s: active() || null });
          else await room.update(pathOf(id), patch);
        } else if (!isDM()) await room.set('pub/tokens/' + room.key('pub/tokens'), { ...patch, ...pos, owner: uid });
        else if (patch.owner) { const k = room.key('pub/tokens'); const u = { ['pub/tokens/' + k]: { ...patch, ...(previewing() ? spawnFor(k, active()) : pos) } }; if (previewing()) u['scenes/' + viewSid() + '/start/' + k] = pos; await room.multi(u) }
        else if (previewing()) await room.set('dm/tokens/' + room.key('dm/tokens'), { ...patch, ...pos, s: viewSid() });
        else if (st.hidden) await room.set('dm/tokens/' + room.key('dm/tokens'), { ...patch, ...pos, s: active() || null, hid: 1 });
        else await room.set('pub/tokens/' + room.key('pub/tokens'), { ...patch, ...pos, s: active() || null });
        w.close();
      } catch (e) { toast(errMsg(e)) }
    };
  }

  /* ---- panel del mapa (DM) ---- */
  const MP = $('#mappanel');
  function toggleMapPanel(force) {
    const on = force ?? !MP.classList.contains('on');
    if (on) { if (SP.classList.contains('on')) toggleScenes(false); closeSheet(); closeChar() }
    MP.classList.toggle('on', on); $('#tools [data-a=map]').classList.toggle('on', on);
    if (!on) { board.setAdjust(false); const a = $('#madj'); if (a) a.checked = false }
    else syncMapPanel();
  }
  MP.innerHTML = `<header><h3>Map</h3><button class="x" type="button" aria-label="Cerrar">✕</button></header>
   <button type="button" class="btn pri wide" id="mup">Upload map</button>
   <p class="help">PNG, JPG o WebP de Dungeondraft, Inkarnate, etc. También <b>.dd2vtt</b> (se ajusta solo). Puedes pegar (Ctrl+V) o arrastrar la imagen al tablero.</p>
   <div class="prog" hidden><i></i></div>
   <input type="file" id="mfile" accept="image/*,.dd2vtt,.uvtt,.df2vtt" hidden>
   <section id="msz"><h4>Fit to the grid</h4>
    <label class="tg"><input type="checkbox" id="madj"><span>Adjust map</span></label>
    <p class="help">Encendido: arrastra el mapa para moverlo. Alt + rueda lo escala bajo el cursor.</p>
    <label class="fld"><span>Scale</span><div class="rng"><input type="range" id="msc" min="-3" max="2" step="0.001"><input type="number" id="mscn" min="1" max="2000" step="0.1" aria-label="Escala en %"><em>%</em></div></label>
    <label class="fld"><span>Squares across</span><input type="number" id="msq" min="1" max="400" step="0.5" placeholder="p.ej. 30"></label>
    <p class="help">Si sabes cuántas casillas de ancho tiene el mapa, escríbelo y se ajusta exacto.</p>
    <button type="button" class="btn wide" id="mcal">Mark one square</button>
    <p class="help">Luego dibuja un recuadro sobre una casilla del mapa (mejor con zoom): la imagen se escala y alinea a la cuadrícula.</p></section>
   <section><h4>Grid</h4>
    <label class="fld"><span>Opacity</span><div class="rng"><input type="range" id="gop" min="0" max="1" step="0.01"><output id="gopv"></output></div></label>
    <label class="fld"><span>Line width</span><div class="rng"><input type="range" id="gw" min="0.5" max="6" step="0.5"><output id="gwv"></output></div></label>
    <label class="fld"><span>Color</span><input type="color" id="gc"></label></section>
   <section id="mvis"><h4>Vision <em class="pre">premium</em></h4>
    <label class="tg"><input type="checkbox" id="von"><span>Players only see around their token</span></label>
    <label class="fld"><span>Sight radius</span><div class="rng"><input type="number" id="vr" min="0" max="500" step="5"><em>ft</em></div></label>
    <label class="tg"><input type="checkbox" id="vsh"><span>Party shares vision</span></label>
    <p class="help">Solo en esta escena. Fuera del círculo el mapa queda a oscuras y no se ven los monstruos. A cada token le puedes dar su propio radio (antorcha, darkvision) en su barra. Tú ves todo, con un contorno de lo que ve cada uno.</p></section>`;
  $('.x', MP).onclick = () => toggleMapPanel(false);
  const visCfg = () => ({ on: false, r: 60, sh: false, ...((st.scene && st.scene.vis) || {}) });
  const setVis = p => sceneSet('vis', { ...visCfg(), ...p });
  $('#von').onchange = e => setVis({ on: e.target.checked });
  $('#vsh').onchange = e => setVis({ sh: e.target.checked });
  $('#vr').onchange = e => { const v = Math.max(0, Math.min(500, Math.round(+e.target.value || 0))); setVis({ r: v }) };
  $('#mup').onclick = () => $('#mfile').click();
  $('#mfile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) uploadMap(f) };
  $('#madj').onchange = e => board.setAdjust(e.target.checked);
  $('#mcal').onclick = () => { if (!(st.scene && st.scene.img)) { toast('Primero sube un mapa'); return } board.startCalib() };
  const toPct = s => Math.round(s * 1000) / 10;
  function syncScaleUI(s) { const r = $('#msc'), n = $('#mscn'); if (!r) return; r.value = Math.log10(s); if (document.activeElement !== n) n.value = toPct(s); const iw = board.imgSize().w; const sq = $('#msq'); if (iw && document.activeElement !== sq) sq.value = Math.round(iw * s / CELL * 10) / 10 }
  $('#msc').oninput = e => board.setMapScale(Math.pow(10, +e.target.value));
  $('#mscn').onchange = e => { const v = +e.target.value; if (v > 0) board.setMapScale(v / 100) };
  $('#msq').onchange = e => board.setSquaresAcross(+e.target.value);
  const grid = () => ({ op: .35, w: 1, c: '#000000', ...((st.scene && st.scene.grid) || {}) });
  let gT = 0;
  const setGrid = p => { const g = { ...grid(), ...p }; st.scene = { ...(st.scene || {}), grid: g }; board.S.scene = { ...(board.S.scene || {}), grid: g }; board.redrawGrid(); drawGridUI(); clearTimeout(gT); gT = setTimeout(() => sceneSet('grid', g), 250) };
  function drawGridUI() { const g = grid(); $('#gopv').textContent = Math.round(g.op * 100) + '%'; $('#gwv').textContent = g.w + ' px' }
  $('#gop').oninput = e => setGrid({ op: +e.target.value });
  $('#gw').oninput = e => setGrid({ w: +e.target.value });
  $('#gc').oninput = e => setGrid({ c: e.target.value });
  function syncMapPanel() {
    if (!MP.classList.contains('on')) return;
    const g = grid(); $('#gop').value = g.op; $('#gw').value = g.w; $('#gc').value = g.c; drawGridUI();
    $('#msz').classList.toggle('off', !(st.scene && st.scene.img));
    syncScaleUI(board.mapState().s || 1);
    const v = visCfg(); $('#mvis').hidden = !mod('vision'); $('#von').checked = !!v.on; $('#vsh').checked = !!v.sh; if (document.activeElement !== $('#vr')) $('#vr').value = v.r;
  }

  async function uploadMap(f) {
    if (!isDM()) return;
    const P = $('.prog', MP), bar = $('.prog i', MP);
    const prog = v => { P.hidden = false; bar.style.width = Math.round(v * 100) + '%' };
    let file = f, ppg = 0;
    try {
      if (/\.(dd2vtt|uvtt|df2vtt)$/i.test(f.name) || f.type === 'application/json') {
        const j = JSON.parse(await f.text());
        ppg = j.resolution && j.resolution.pixels_per_grid;
        const bin = atob(j.image), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        file = new Blob([u], { type: 'image/png' });
      }
      toggleMapPanel(true); prog(.03); toast('Preparando el mapa…');
      const { blob, w, h } = await compress(file, 'map');
      const bmpW = (await createImageBitmap(file)).width;
      const shrink = w / bmpW; // si se achicó para no pasar de 4096 px
      const hash = await upload(room, blob, v => prog(.05 + v * .95));
      let s = 1;
      if (ppg) s = CELL / (ppg * shrink);
      else { const m = f.name.match(/(\d{1,3})\s*[x×]\s*(\d{1,3})/i); if (m && Math.abs((+m[1] / +m[2]) / (w / h) - 1) < .06) { s = +m[1] * CELL / w; toast(`Detecté ${m[1]}×${m[2]} casillas en el nombre del archivo: lo ajusté a la cuadrícula.`, 4000) } }
      const base = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 40);
      const cur = viewSid() && st.scenes[viewSid()];
      if (cur && !cur.img && /^Scene \d+$/.test(cur.name || '') && base) sceneSet('name', base);
      if (!viewSid()) await newScene((f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 40)) || 'Scene 1');
      await sceneSet('img', { h: hash, w, ht: h, name: f.name.slice(0, 80) });
      await sceneSet('map', { x: 0, y: 0, s });
      if (ppg) toast('Mapa de Universal VTT: escala ajustada sola.');
      else if (s === 1) toast('Mapa subido. Ajústalo a la cuadrícula con «Squares across» o «Mark one square».', 4500);
      setTimeout(() => board.fitMap(), 300);
    } catch (e) { toast('No se pudo subir el mapa: ' + (e.message || e)) }
    P.hidden = true;
  }
  // Pegar o arrastrar una imagen sobre el tablero (DM): mapa nuevo
  addEventListener('paste', e => { if (!isDM() || document.querySelector('.dlg-w')) return; const f = [...((e.clipboardData || {}).files || [])][0]; if (f && /^image\//.test(f.type)) { e.preventDefault(); uploadMap(f) } });
  const BD = $('#board');
  BD.addEventListener('dragover', e => { if (isDM() && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); BD.classList.add('drop') } });
  BD.addEventListener('dragleave', () => BD.classList.remove('drop'));
  BD.addEventListener('drop', e => { BD.classList.remove('drop'); if (!isDM()) return; const f = e.dataTransfer.files[0]; if (f) { e.preventDefault(); uploadMap(f) } });
  $('#empty').onclick = () => toggleMapPanel(true);

  /* ---- escenas (DM): varios mapas, preparados en secreto, con vista previa ---- */
  const SP = $('#scpanel');
  function toggleScenes(force) {
    const on = force ?? !SP.classList.contains('on');
    if (on) { toggleMapPanel(false); closeSheet(); closeChar() }
    SP.classList.toggle('on', on); $('#tools [data-a=scenes]').classList.toggle('on', on);
    drawScenes();
  }
  /* Carpetas de escenas (solo DM): dm/folders/<fid> = { n, p: carpeta madre }, y cada escena guarda fo = <fid>.
     Plegadas o abiertas se recuerda en este dispositivo. */
  const FK = 'mesa-scfold-' + room.code;
  let shut = new Set(); try { shut = new Set(JSON.parse(ls(FK) || '[]')) } catch (e) { }
  const saveShut = () => ls(FK, JSON.stringify([...shut]));
  const fOf = id => { const f = st.scenes[id] && st.scenes[id].fo; return f && st.folders[f] ? f : '' };
  const fParent = f => { const p = st.folders[f] && st.folders[f].p; return p && st.folders[p] ? p : '' };
  const fPath = f => { const a = []; for (let k = f, n = 0; k && n < 20; k = fParent(k), n++) a.unshift(st.folders[k].n || 'Folder'); return a.join(' / ') };
  const fUnder = (f, anc) => { for (let k = f, n = 0; k && n < 20; k = fParent(k), n++) if (k === anc) return true; return false };
  const byTime = o => Object.entries(o).sort((a, b) => (a[1].created || 0) - (b[1].created || 0));
  const icF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/></svg>';
  function drawScenes() {
    if (!isDM() || !SP.classList.contains('on')) return;
    const act = active(), vs = viewSid(), scenes = byTime(st.scenes), folders = byTime(st.folders);
    const sceneLi = ([id, sc]) => { const u = sc.img ? urlOf(sc.img.h) : ''; return `<li class="sc${id === act ? ' live' : ''}${id === vs ? ' view' : ''}" draggable="true" data-sid="${esc(id)}">
      <button type="button" class="sc-v" data-v="${esc(id)}" title="Mirar esta escena"><span class="sc-th"${u ? ` style="background-image:url('${esc(u)}')"` : ''}></span><span class="sc-t"><b title="${esc(sc.name || 'Scene')}">${esc(sc.name || 'Scene')}</b><small>${id === act ? 'Live · players here' : id === vs ? 'Previewing' : (sc.img ? '' : 'No map yet')}</small></span></button>
      <span class="sc-a">${id !== act ? `<button type="button" class="btn sm pri" data-live="${esc(id)}" title="Llevar a los jugadores a esta escena">Go live</button>` : ''}<button type="button" class="ib" data-mv="${esc(id)}" title="Mover a una carpeta" aria-label="Mover a una carpeta">${icF}</button><button type="button" class="ib" data-ren="${esc(id)}" title="Cambiar el nombre" aria-label="Cambiar el nombre">✎</button>${id !== act ? `<button type="button" class="ib" data-del="${esc(id)}" title="Borrar la escena" aria-label="Borrar la escena">✕</button>` : ''}</span></li>` };
    const count = f => scenes.filter(([id]) => fUnder(fOf(id), f)).length;
    const hasLive = f => act && fUnder(fOf(act), f);
    const level = (f, d) => {
      const subs = folders.filter(([k]) => fParent(k) === f), mine = scenes.filter(([id]) => fOf(id) === f);
      return subs.map(([k, fo]) => { const open = !shut.has(k), n = count(k); return `<li class="fo${open ? ' open' : ''}${hasLive(k) ? ' haslive' : ''}" data-fid="${esc(k)}">
        <div class="fo-h" data-drop="${esc(k)}"><button type="button" class="fo-t" data-tg="${esc(k)}" aria-expanded="${open}" title="${open ? 'Plegar' : 'Abrir'}"><i class="car">▸</i>${icF}<b>${esc(fo.n || 'Folder')}</b><small>${n}</small>${hasLive(k) ? '<em title="La escena en vivo está aquí"></em>' : ''}</button>
        <span class="sc-a"><button type="button" class="ib" data-fnew="${esc(k)}" title="Nueva escena en esta carpeta" aria-label="Nueva escena en esta carpeta">＋</button><button type="button" class="ib" data-fsub="${esc(k)}" title="Nueva subcarpeta" aria-label="Nueva subcarpeta">${icF}</button><button type="button" class="ib" data-fren="${esc(k)}" title="Cambiar el nombre" aria-label="Cambiar el nombre de la carpeta">✎</button><button type="button" class="ib" data-fdel="${esc(k)}" title="Borrar la carpeta (las escenas no se borran: suben un nivel)" aria-label="Borrar la carpeta">✕</button></span></div>
        ${open ? `<ul class="scl sub">${level(k, d + 1)}</ul>` : ''}</li>` }).join('') + mine.map(sceneLi).join('');
    };
    SP.innerHTML = `<header><h3>Scenes</h3><button class="x" type="button" aria-label="Cerrar">✕</button></header>
     <p class="help">Prepara mapas sin que los jugadores los vean. Toca una escena para mirarla; «Go live» lleva a todos allí. Ordénalas en carpetas: arrastra una escena a una carpeta o usa ${icF.replace('<svg', '<svg class="inl"')}.</p>
     <ul class="scl root" data-drop="">${level('', 0)}</ul>
     <div class="sc-new"><button type="button" class="btn" id="scnew">＋ New scene</button><button type="button" class="btn" id="fonew">＋ Folder</button></div>`;
    $('.x', SP).onclick = () => toggleScenes(false);
  }
  async function sceneIn(fo) {
    const id = await newScene('Scene ' + (Object.keys(st.scenes).length + 1), fo);
    if (fo) { shut.delete(fo); saveShut() }
    st.viewSid = id === active() ? null : id; showScene(); toggleMapPanel(true);
  }
  function askName(title, val, cb) {
    const w = dialog(title, `<div class="row2 ren"><input id="scn" maxlength="40" value="${esc(val)}"><button class="btn pri" type="button" id="scok">Save</button></div>`);
    const ok = () => { const n = $('#scn', w).value.trim(); if (n) cb(n); w.close() };
    $('#scok', w).onclick = ok; $('#scn', w).onkeydown = ev => { if (ev.key === 'Enter') ok() };
    setTimeout(() => { const i = $('#scn', w); i.focus(); i.select() }, 30);
  }
  const newFolder = p => askName('New folder', '', n => { const k = room.key('dm/folders'); if (p) { shut.delete(p); saveShut() } room.set('dm/folders/' + k, { n, p: p || null, created: Date.now() }).catch(e => toast(errMsg(e))) });
  function moveScene(id, fo) {
    if (fOf(id) === fo) return;
    sceneSetId(id, 'fo', fo || null);
    if (fo) { shut.delete(fo); saveShut() }
    toast((st.scenes[id].name || 'Scene') + ' → ' + (fo ? fPath(fo) : 'Scenes'));
  }
  function moveDialog(id) {
    const opts = [['', 'Scenes (sin carpeta)']].concat(byTime(st.folders).map(([k]) => [k, fPath(k)]).sort((a, b) => a[1].localeCompare(b[1])));
    const cur = fOf(id);
    const w = dialog('Move to folder', `<ul class="mvl">${opts.map(([k, l]) => `<li><button type="button" class="${k === cur ? 'on' : ''}" data-to="${esc(k)}">${icF}${esc(l)}</button></li>`).join('')}</ul>
      <button type="button" class="btn sm" id="mvnew">＋ New folder</button>`);
    w.addEventListener('click', e => { const b = e.target.closest('[data-to]'); if (b) { moveScene(id, b.dataset.to); w.close() } });
    $('#mvnew', w).onclick = () => { w.close(); askName('New folder', '', n => { const k = room.key('dm/folders'); room.set('dm/folders/' + k, { n, p: null, created: Date.now() }).then(() => moveScene(id, k)).catch(e => toast(errMsg(e))) }) };
  }
  SP.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.v) { st.viewSid = d.v === active() ? null : d.v; board.select(null); showScene() }
    else if (d.live) goLive(d.live);
    else if (d.ren) askName('Rename scene', st.scenes[d.ren].name || '', n => sceneSetId(d.ren, 'name', n));
    else if (d.mv) moveDialog(d.mv);
    else if (d.tg) { shut.has(d.tg) ? shut.delete(d.tg) : shut.add(d.tg); saveShut(); drawScenes() }
    else if (d.fnew != null) sceneIn(d.fnew);
    else if (d.fsub) newFolder(d.fsub);
    else if (d.fren) askName('Rename folder', st.folders[d.fren].n || '', n => room.set('dm/folders/' + d.fren + '/n', n).catch(er => toast(errMsg(er))));
    else if (b.id === 'scnew') sceneIn('');
    else if (b.id === 'fonew') newFolder('');
    else if (d.del || d.fdel) {
      if (!d.sure) { d.sure = 1; b.textContent = '¿?'; b.title = 'Toca otra vez para borrar'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = '✕' } }, 2500); return }
      if (d.del) {
        const id = d.del, u = { ['scenes/' + id]: null };
        for (const [k, t] of Object.entries(st.dmt)) if (t.s === id) u['dm/tokens/' + k] = null;
        if (st.viewSid === id) st.viewSid = null;
        room.multi(u).catch(er => toast(errMsg(er)));
      } else {
        // Borrar una carpeta no borra nada más: lo que tenía adentro sube a la carpeta madre.
        const f = d.fdel, up = fParent(f) || null, u = { ['dm/folders/' + f]: null };
        for (const [k] of Object.entries(st.folders)) if (fParent(k) === f) u['dm/folders/' + k + '/p'] = up;
        for (const [id] of Object.entries(st.scenes)) if (fOf(id) === f) { u['scenes/' + id + '/fo'] = up; if (id === active()) u['pub/scene/fo'] = up }
        room.multi(u).catch(er => toast(errMsg(er)));
      }
    }
  });
  // Arrastrar escenas (y carpetas) a otra carpeta, en PC.
  let dragK = null;
  SP.addEventListener('dragstart', e => { const li = e.target.closest('li.sc'); if (!li) return; dragK = li.dataset.sid; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragK); li.classList.add('drag') });
  SP.addEventListener('dragend', () => { dragK = null; $$('.drag,.dropon', SP).forEach(x => x.classList.remove('drag', 'dropon')) });
  SP.addEventListener('dragover', e => { if (!dragK) return; const t = e.target.closest('[data-drop]'); if (!t) return; e.preventDefault(); $$('.dropon', SP).forEach(x => x !== t && x.classList.remove('dropon')); t.classList.add('dropon') });
  SP.addEventListener('dragleave', e => { const t = e.target.closest('[data-drop]'); if (t && !t.contains(e.relatedTarget)) t.classList.remove('dropon') });
  SP.addEventListener('drop', e => { if (!dragK) return; const t = e.target.closest('[data-drop]'); if (!t) return; e.preventDefault(); const id = dragK; dragK = null; t.classList.remove('dropon'); moveScene(id, t.dataset.drop) });
  function sceneSetId(id, sub, v) { const u = { ['scenes/' + id + '/' + sub]: v }; if (id === active()) u['pub/scene/' + sub] = v; return room.multi(u).catch(e => toast(errMsg(e))) }
  function drawPreviewBar() {
    const P = $('#pbar');
    document.body.classList.toggle('pv', previewing());
    if (!previewing()) { P.classList.remove('on'); $('#board').classList.remove('preview'); return }
    const sc = st.scenes[viewSid()] || {}, a = st.scenes[active()] || {};
    P.innerHTML = `<span><b>Preview:</b> ${esc(sc.name || 'Scene')} <small>· los jugadores siguen en ${esc(a.name || 'otra escena')}. Arrastra sus tokens transparentes para elegir dónde aparecerán.</small></span><button type="button" class="btn sm pri" data-a="live">Go live</button><button type="button" class="btn sm" data-a="back">Back to live</button>`;
    P.classList.add('on'); $('#board').classList.add('preview');
    P.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.a === 'live') goLive(viewSid()); else { st.viewSid = null; board.select(null); showScene() } };
  }

  /* ---- monstruos (DM): bestiario, "Mis criaturas" de la hoja, biblioteca de la mesa y fichas nuevas ---- */
  async function monsterDialog() {
    const w = dialog('Add monster', `<div class="seg mtabs"><button type="button" data-s="srd" class="on">SRD 3.5</button><button type="button" data-s="mine">My creatures</button><button type="button" data-s="lib">Library</button></div>
      <input id="mq" type="search" placeholder="Buscar por nombre, tipo o CR…" aria-label="Buscar">
      <ul class="mlist" aria-label="Resultados"><li class="ld">Cargando el bestiario…</li></ul>
      <div class="row2"><label class="fld"><span>How many</span><input id="mcount" type="number" min="1" max="20" value="1"></label>
      <label class="fld"><span>HP</span><select id="mhp"><option value="avg">Average</option><option value="roll">Roll for each</option></select></label></div>
      <p class="help">Toca una criatura para ponerla en el mapa${st.hidden ? ' (modo Hidden: solo tú la verás)' : ''}. Su ficha queda editable y solo la ves tú.</p>
      <div class="dlg-a"><button type="button" class="btn" id="mblank">Blank sheet</button><button type="button" class="btn" id="mpaste">Paste stat block</button><span></span></div>`, { cls: 'wide' });
    let src = 'srd', data = { srd: [], mine: [], lib: [] };
    const H = hojaLocal();
    data.mine = H.mine.map(m => ({ n: m.n || 'Sin nombre', k: m.k || '', cr: m.cr || '', sheet: () => ({ ...Object.fromEntries(MF.map(([f]) => [f, m[f] || ''])) }), img: H.img['m:' + m.id] && H.img['m:' + m.id].d }));
    const lib = await be.get('users/' + uid + '/monsters').catch(() => null) || {};
    data.lib = Object.entries(lib).map(([k, m]) => ({ n: m.n || 'Sin nombre', k: m.k || '', cr: m.cr || '', sheet: () => ({ ...m }), lid: k }));
    const L = $('.mlist', w), q = $('#mq', w);
    const draw = () => {
      const f = q.value.trim().toLowerCase(), all = data[src];
      const rank = m => { const n = m.n.toLowerCase(); return n === f ? 0 : n.startsWith(f) ? 1 : new RegExp('\\b' + f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(n) ? 2 : n.includes(f) ? 3 : 4 };
      const r = all.filter(m => !f || (m.n + ' ' + m.k + ' cr ' + m.cr).toLowerCase().includes(f)).sort((a, b) => f ? rank(a) - rank(b) : 0).slice(0, 80);
      L.innerHTML = r.length ? r.map((m, i) => `<li><button type="button" data-i="${all.indexOf(m)}"><b>${esc(m.n)}</b><small>${esc(m.k)}${m.cr ? ' · CR ' + esc(m.cr) : ''}${m.pi ? ' · solo nombre y link' : ''}</small></button></li>`).join('')
        : `<li class="ld">${src === 'mine' ? 'No hay criaturas en «Mis criaturas» de tu hoja en este navegador.' : src === 'lib' ? 'Aún no guardas criaturas. Usa «Save to library» en una ficha.' : 'Sin resultados'}</li>`;
    };
    loadSRD().then(M => { data.srd = M.m.map(m => ({ n: m.n, k: m.t || m.k || '', cr: m.cr || '', pi: !m.h, sheet: () => fromSRD(m), img: H.img['s:' + m.n] && H.img['s:' + m.n].d })); draw() }).catch(() => { L.innerHTML = '<li class="ld">No se pudo cargar el bestiario.</li>' });
    q.oninput = draw;
    $('.mtabs', w).onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; src = b.dataset.s; $$('.mtabs button', w).forEach(x => x.classList.toggle('on', x === b)); draw() };
    L.onclick = async e => {
      const b = e.target.closest('[data-i]'); if (!b) return; const m = data[src][+b.dataset.i];
      b.disabled = true; await addMonsters(m.sheet(), +$('#mcount', w).value || 1, $('#mhp', w).value === 'roll', m.img); w.close();
    };
    $('#mblank', w).onclick = async () => { const id = (await addMonsters({ n: 'Creature' }, 1, false))[0]; w.close(); if (id) openSheet(id) };
    $('#mpaste', w).onclick = () => {
      w.close();
      const d = dialog('Paste stat block', `<p class="help">Pega el bloque de estadísticas (una línea por dato: «Hit Dice 2d8+4 (13 hp)», «Attack …», «Saves …»). Lo que no reconozca queda en Notes.</p><textarea id="pt" rows="10" placeholder="Goblin&#10;Small Humanoid (Goblinoid)&#10;Hit Dice: 1d8+1 (5 hp)&#10;Initiative: +1&#10;…"></textarea><div class="dlg-a"><span></span><button type="button" class="btn pri" id="pok">Add</button></div>`);
      $('#pok', d).onclick = async () => { const sh = fromText($('#pt', d).value); if (!sh.n) sh.n = 'Creature'; const id = (await addMonsters(sh, 1, false))[0]; d.close(); if (id) openSheet(id) };
    };
  }
  async function addMonsters(sheet, count, roll, imgData) {
    let img = null;
    if (imgData) { try { const bl = await (await fetch(imgData)).blob(); const { blob } = await compress(bl, 'token'); img = await upload(room, blob) } catch (e) { } }
    const size = cellsOf(sheet), c = board.centerWorld(), bx = Math.floor(c.x / CELL), by = Math.floor(c.y / CELL), u = {}, ids = [];
    for (let i = 0; i < count; i++) {
      const hp = hpOf(sheet, roll);
      const t = { name: count > 1 ? `${sheet.n} ${i + 1}` : sheet.n, color: '#ff7a7a', size, hp: hp ? { c: hp, m: hp } : null, hpv: 'none', mon: 1, img, x: bx + (i % 5) * size, y: by + Math.floor(i / 5) * size };
      let k;
      if (previewing()) { k = room.key('dm/tokens'); u['dm/tokens/' + k] = { ...t, s: viewSid() } }
      else if (st.hidden) { k = room.key('dm/tokens'); u['dm/tokens/' + k] = { ...t, s: active() || null, hid: 1 } }
      else { k = room.key('pub/tokens'); u['pub/tokens/' + k] = { ...t, s: active() || null } }
      u['dm/sheets/' + k] = { ...sheet, n: t.name }; ids.push(k);
    }
    try { await room.multi(u); toast(count > 1 ? `${count} × ${sheet.n} en el mapa` : `${sheet.n} en el mapa${st.hidden ? ' (oculto)' : ''}`) } catch (e) { toast(errMsg(e)); return [] }
    return ids;
  }
  /* ---- ficha de la criatura (solo DM): editable y con tiradas ---- */
  const SH = $('#shpanel'); let sheetId = null, shT = {};
  function openSheet(id) {
    if (!st.sheets[id]) { const t = tok(id) || {}; room.set('dm/sheets/' + id, { n: t.name || 'Creature' }).catch(e => toast(errMsg(e))) }
    sheetId = id; toggleMapPanel(false); if (SP.classList.contains('on')) toggleScenes(false); closeChar();
    SH.classList.add('on'); SH.innerHTML = ''; drawSheet();
  }
  function closeSheet() { sheetId = null; SH.classList.remove('on') }
  const sg2 = n => (n < 0 ? '−' : '+') + Math.abs(n);
  function drawSheet() {
    if (!sheetId || !SH.classList.contains('on')) return;
    const sh = st.sheets[sheetId]; if (!sh) return;
    if (SH.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) { drawRolls(sh); return }
    SH.innerHTML = `<header><h3>Sheet</h3><button class="x" type="button" aria-label="Cerrar">✕</button></header>
      <input class="sh-n" data-f="n" value="${esc(sh.n || '')}" aria-label="Nombre">
      <div class="sh-rolls"></div>
      <div class="sh-f">${MF.filter(([f]) => f !== 'n').map(([f, l]) => `<label class="fld"><span>${l}</span>${['xr', 'sq', 'x', 'fat', 'atk'].includes(f) ? `<textarea data-f="${f}" rows="${f === 'xr' || f === 'x' || f === 'sq' ? 3 : 2}">${esc(sh[f] || '')}</textarea>` : `<input data-f="${f}" value="${esc(sh[f] || '')}">`}</label>`).join('')}</div>
      <div class="dlg-a"><button type="button" class="btn sm" id="shlib" title="Guardarla para usarla en otras mesas">Save to library</button><span></span>${sh.src ? `<a class="btn sm" href="${esc(sh.src)}" target="_blank" rel="noopener">Source ↗</a>` : ''}</div>`;
    $('.x', SH).onclick = closeSheet;
    $('#shlib').onclick = () => { const k = room.key('users'); be.set('users/' + uid + '/monsters/' + k, { ...st.sheets[sheetId], ts: Date.now() }).then(() => toast('Guardada en tu biblioteca')).catch(e => toast(errMsg(e))) };
    drawRolls(sh);
  }
  function drawRolls(sh) {
    const R = $('.sh-rolls', SH); if (!R) return;
    const ini = initOf(sh), sv = saves(sh), at = attacks(sh), nm = sh.n || 'Creature';
    R.innerHTML = `<div class="chips">${sh.ini ? `<button type="button" class="rl" data-r="ini">Init ${sg2(ini)}</button>` : ''}${sv.map(([k, v]) => `<button type="button" class="rl" data-r="sv:${k}:${v}">${k} ${sg2(v)}</button>`).join('')}</div>
      ${at.length ? `<ul class="atks">${at.map((a, i) => `<li><span>${a.n > 1 ? a.n + ' × ' : ''}${esc(a.name)} <small>${a.kind}</small></span><button type="button" class="rl" data-r="a:${i}">${sg2(a.bonus)}</button>${a.dmg ? `<button type="button" class="rl dmg" data-r="d:${i}">${a.dmg.n}d${a.dmg.d}${a.dmg.b ? sg2(a.dmg.b) : ''}</button>` : ''}</li>`).join('')}</ul>` : '<p class="help">Escribe sus ataques como en el SRD («Claw +5 melee (1d4+2)») y aparecerán aquí para tirarlos.</p>'}
      <p class="help">Las tiradas siguen el interruptor ${st.hidden ? '<b class="hidtxt">Hidden</b>' : '<b>Public</b>'}.</p>`;
    R.onclick = e => {
      const b = e.target.closest('[data-r]'); if (!b) return; const r = b.dataset.r.split(':');
      if (r[0] === 'ini') window.mesaRoll({ label: nm + ' · Initiative', dice: [{ n: 1, d: 20 }], bonus: ini });
      else if (r[0] === 'sv') window.mesaRoll({ label: nm + ' · ' + r[1], dice: [{ n: 1, d: 20 }], bonus: +r[2] });
      else { const a = at[+r[1]]; if (r[0] === 'a') window.mesaRoll({ label: nm + ' · ' + a.name, dice: [{ n: 1, d: 20 }], bonus: a.bonus }); else window.mesaRoll({ label: nm + ' · ' + a.name + ' dmg', dice: [{ n: a.dmg.n, d: a.dmg.d }], bonus: a.dmg.b }) }
    };
  }
  SH.addEventListener('input', e => {
    const f = e.target.dataset.f; if (!f || !sheetId) return; const id = sheetId, v = e.target.value;
    clearTimeout(shT[f]); shT[f] = setTimeout(() => {
      const u = { ['dm/sheets/' + id + '/' + f]: v };
      if (f === 'n') u[pathOf(id) + '/name'] = v || 'Creature';
      room.multi(u).catch(er => toast(errMsg(er)));
    }, 400);
    if (['atk', 'fat', 'sv', 'ini', 'n'].includes(f)) drawRolls({ ...st.sheets[id], [f]: v });
  });

  /* ---- panel maestro de módulos (DM) ---- */
  function modsDialog() {
    const w = dialog('Table modules', `<p class="help">Enciende o apaga funciones para esta mesa. Los jugadores ven el cambio al instante.</p>
      ${['basic', 'premium'].map(tr => `<h4 class="tier t-${tr}">${TIERS[tr].name}<small>${TIERS[tr].es}</small></h4>
      <ul class="mods">${MODULES.filter(m => m.tier === tr).map(m => { const ok = entitled(m, plan()); return `<li class="${m.soon ? 'soon' : ''}${ok ? '' : ' locked'}"><label class="tg"><input type="checkbox" data-m="${m.id}" ${modOn(st.mods, m.id, plan()) ? 'checked' : ''} ${m.soon || !ok ? 'disabled' : ''}><span>${esc(m.name)}${m.tier === 'premium' ? ' <em class="pre">premium</em>' : ''}${m.soon ? ' <em>soon</em>' : ''}${ok ? '' : ' <em>🔒</em>'}</span></label><small>${esc(m.es)}</small></li>` }).join('')}</ul>`).join('')}
      ${UNLOCK_ALL ? '<p class="help">Por ahora todas las funciones premium están abiertas mientras se prueban.</p>' : ''}
      <section class="ren"><h4>Table name</h4><div class="row2"><input id="rn" maxlength="60" value="${esc(st.meta.name || '')}"><button class="btn" type="button" id="rnok">Save</button></div></section>`);
    w.addEventListener('change', e => { const m = e.target.dataset.m; if (m) room.set('mods/' + m, e.target.checked).catch(er => toast(errMsg(er))) });
    $('#rnok', w).onclick = () => { const n = $('#rn', w).value.trim(); if (n) room.set('meta/name', n).then(() => toast('Nombre guardado')).catch(er => toast(errMsg(er))) };
  }
  later.forEach(f => f());
}

boot();
