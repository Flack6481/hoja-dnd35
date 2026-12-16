// Mesa virtual D&D 3.5: pantalla de inicio, sala, herramientas y paneles.
import { firebaseBackend } from './backend-firebase.js';
import { FIREBASE } from './config.js';
import { openRoom, createRoom, joinRoom, cleanCode, validCode } from './room.js';
import { createBoard, CELL } from './board.js';
import { createDice } from './dice.js';
import { compress, upload, imgURL } from './images.js';
import { MODULES, modOn } from './modules.js';
import { $, $$, esc, ls, toast, dialog, COLORS, initials } from './ui.js';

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
  const uid = user.uid;
  const st = { meta, members: {}, presence: {}, mods: {}, scene: null, tool: 'select', toks: {}, me: { ...me0 } };
  const isDM = () => st.meta && st.meta.dm === uid;
  const mod = id => modOn(st.mods, id);
  document.body.classList.toggle('dm', isDM());
  $('#rname').textContent = meta.name || 'Mesa';
  $('#rcode').textContent = room.code;
  $('#rrole').textContent = isDM() ? 'DM' : 'Player';

  /* ---- tablero ---- */
  const board = createBoard($('#board'), {
    mod,
    canMove: t => isDM() || (t && t.owner === uid),
    saveToken: (id, patch) => room.update('pub/tokens/' + id, patch).catch(e => toast(errMsg(e))),
    saveMap: m => { if (isDM()) room.set('scenes/main/map', m).catch(e => toast(errMsg(e))) },
    hasCam: () => !!ls('mesa-cam-' + room.code),
    saveCam: c => ls('mesa-cam-' + room.code, JSON.stringify(c)),
    onSelect: (id, t) => tokBar(id, t),
    onMapScale: s => syncScaleUI(s),
    onMapLoaded: () => syncMapPanel(),
    onCalib: on => { const b = $('#mcal'); if (b) b.classList.toggle('on', on) }
  });
  try { const c = JSON.parse(ls('mesa-cam-' + room.code) || 'null'); if (c && c.z) setTimeout(() => board.setCam(c), 0) } catch (e) { }
  const imgU = h => imgURL(room, h);

  /* ---- suscripciones ---- */
  room.on('meta', m => { if (!m) return; st.meta = m; $('#rname').textContent = m.name || 'Mesa'; document.body.classList.toggle('dm', isDM()) });
  room.on('members', m => { st.members = m || {}; drawPeople() }, e => console.warn(e));
  room.on('presence', p => { st.presence = p || {}; drawPeople() }, () => { });
  room.presence(uid);
  room.on('mods', m => { st.mods = m || {}; applyMods() });
  room.on('scenes/main', sc => {
    const hadCam = !!ls('mesa-cam-' + room.code);
    st.scene = sc;
    board.setScene(sc, imgU).then(() => { if (!hadCam) { } });
    syncMapPanel();
    $('#empty').hidden = !!(sc && sc.img) || !isDM();
  });
  const tokIn = async (id, t) => {
    st.toks[id] = t;
    let url = '';
    if (t.img) url = await imgU(t.img).catch(() => '');
    if (st.toks[id] !== t) return;
    board.upsertTok(id, { ...t, imgUrl: url });
    drawMyTokBtn();
  };
  room.onChild('pub/tokens', { add: tokIn, change: tokIn, remove: id => { delete st.toks[id]; board.removeTok(id); drawMyTokBtn() } });

  /* ---- dados ---- */
  const dice = createDice({
    room, me: { uid }, mod,
    who: () => ({ n: st.me.name, c: st.me.color }),
    isDM, hidden: () => isDM() && st.hiddenRoll,
    area: () => { const r = board.rect(); return { x0: r.left + r.width * .22, x1: r.left + r.width * .78, y0: r.top + r.height * .3, y1: r.top + r.height * .7 } },
    from: u => { const id = Object.keys(st.toks).find(k => st.toks[k].owner === u); const p = id && board.tokScreen(id); if (!p) return null; const r = board.rect(); const x = r.left + p.x, y = r.top + p.y; return x > r.left && x < r.right && y > r.top && y < r.bottom ? { x, y } : null }
  });
  window.mesaRoll = dice.roll;
  const HR = $('#dhid');
  const setHid = v => { st.hiddenRoll = !!v; HR.classList.toggle('on', st.hiddenRoll); HR.textContent = st.hiddenRoll ? 'Hidden' : 'Public'; HR.title = st.hiddenRoll ? 'Tus tiradas solo las ves tú. Toca para hacerlas públicas.' : 'Todos ven tus tiradas. Toca para ocultarlas.' };
  setHid(false); HR.onclick = () => { setHid(!st.hiddenRoll); toast(st.hiddenRoll ? 'Tiradas ocultas: solo tú las ves' : 'Tiradas públicas') };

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
    if (b.dataset.tool) setTool(st.tool === b.dataset.tool && b.dataset.tool !== 'select' ? 'select' : b.dataset.tool);
    else if (b.dataset.a === 'fit') board.fitMap();
    else if (b.dataset.a === 'map') toggleMapPanel();
    else if (b.dataset.a === 'tok') isDM() ? tokDialog(null) : myToken();
    else if (b.dataset.a === 'mods') modsDialog();
  };
  addEventListener('keydown', e => {
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'm' || e.key === 'M') setTool(st.tool === 'measure' ? 'select' : 'measure');
    else if (e.key === 'v' || e.key === 'V' || e.key === 'Escape') { setTool('select'); board.select(null) }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && board.S.sel) delTok(board.S.sel);
    else if (e.key === 'f' || e.key === 'F') board.fitMap();
  });
  function applyMods() {
    $('#tools [data-tool=measure]').hidden = !mod('ruler');
    if (!mod('ruler') && st.tool === 'measure') setTool('select');
  }
  applyMods(); setTool('select');

  /* ---- mi token (jugador) ---- */
  const myTokId = () => Object.keys(st.toks).find(k => st.toks[k].owner === uid);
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
    const k = room.key('pub/tokens');
    room.set('pub/tokens/' + k, t).then(() => toast('Token puesto. Arrástralo para moverlo; tócalo para editarlo.')).catch(e => toast(errMsg(e)));
  }
  drawMyTokBtn();

  /* ---- barra del token seleccionado ---- */
  function tokBar(id, t) {
    const B = $('#tokbar');
    if (!id || !t) { B.classList.remove('on'); return }
    const can = isDM() || t.owner === uid;
    const owner = t.owner && st.members[t.owner];
    B.innerHTML = `<span class="tb-n" style="--c:${esc(t.color || '#c9a0ff')}"><i></i>${esc(t.name || 'Token')}${owner && t.owner !== uid ? `<small>${esc(owner.name)}</small>` : ''}</span>${can ? `<button type="button" class="btn sm" data-a="edit">Edit</button><button type="button" class="btn sm danger" data-a="del" title="Quitar este token">Remove</button>` : ''}`;
    B.classList.add('on');
    B.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.a === 'edit') tokDialog(id); else delTok(id) };
  }
  function delTok(id) {
    const t = st.toks[id]; if (!t || !(isDM() || t.owner === uid)) return;
    const b = $('#tokbar [data-a=del]');
    if (b && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Sure?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Remove' } }, 2500); return }
    room.remove('pub/tokens/' + id).catch(e => toast(errMsg(e)));
    board.select(null);
  }

  /* ---- crear / editar token ---- */
  function tokDialog(id) {
    const t = id ? st.toks[id] : { name: '', color: COLORS[1], size: 1, owner: '' };
    const mem = Object.entries(st.members).filter(([k]) => k !== st.meta.dm);
    let img = t.img || '', pick = t.color || COLORS[0];
    const w = dialog(id ? 'Edit token' : 'New token', `
      <div class="tkd"><button type="button" class="tk-pic" title="Imagen del token: toca para elegir, o pega/arrastra una imagen" style="--c:${esc(pick)}"><span>${esc(initials(t.name))}</span></button>
      <div class="tkd-f"><label class="fld"><span>Name</span><input id="tk-n" maxlength="40" value="${esc(t.name)}"></label>
      <div class="sw-row" role="radiogroup" aria-label="Color">${COLORS.map(c => `<button type="button" class="swc${c === pick ? ' on' : ''}" data-c="${c}" style="--c:${c}" aria-label="Color ${c}"></button>`).join('')}</div></div></div>
      ${isDM() ? `<div class="row2"><label class="fld"><span>Size</span><select id="tk-s">${SIZES.map(([n, v]) => `<option value="${v}"${(t.size || 1) === v ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="fld"><span>Owner</span><select id="tk-o"><option value="">— DM —</option>${mem.map(([k, m]) => `<option value="${esc(k)}"${t.owner === k ? ' selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label></div>
      <p class="help">El dueño puede mover su token. Tú, como DM, puedes mover todos.</p>` : ''}
      <input type="file" id="tk-f" accept="image/*" hidden>
      <div class="dlg-a">${id ? '<button type="button" class="btn danger" id="tk-d">Remove</button>' : ''}<span></span><button type="button" class="btn pri" id="tk-ok">${id ? 'Save' : 'Add'}</button></div>`);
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
    const del = $('#tk-d', w); if (del) del.onclick = () => { if (!del.dataset.sure) { del.dataset.sure = 1; del.textContent = 'Sure?'; return } room.remove('pub/tokens/' + id).catch(er => toast(errMsg(er))); board.select(null); w.close() };
    $('#tk-ok', w).onclick = async () => {
      const n = $('#tk-n', w).value.trim() || 'Token';
      const patch = { name: n, color: pick, img: img || null };
      if (isDM()) { patch.size = +$('#tk-s', w).value || 1; patch.owner = $('#tk-o', w).value || null }
      try {
        if (id) await room.update('pub/tokens/' + id, patch);
        else { const c = board.centerWorld(); const k = room.key('pub/tokens'); await room.set('pub/tokens/' + k, { ...patch, x: Math.floor(c.x / CELL), y: Math.floor(c.y / CELL), owner: patch.owner || (isDM() ? null : uid) }) }
        w.close();
      } catch (e) { toast(errMsg(e)) }
    };
  }

  /* ---- panel del mapa (DM) ---- */
  const MP = $('#mappanel');
  function toggleMapPanel(force) {
    const on = force ?? !MP.classList.contains('on');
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
    <label class="fld"><span>Color</span><input type="color" id="gc"></label></section>`;
  $('.x', MP).onclick = () => toggleMapPanel(false);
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
  const setGrid = p => { const g = { ...grid(), ...p }; st.scene = { ...(st.scene || {}), grid: g }; board.S.scene = { ...(board.S.scene || {}), grid: g }; board.redrawGrid(); drawGridUI(); clearTimeout(gT); gT = setTimeout(() => room.set('scenes/main/grid', g).catch(e => toast(errMsg(e))), 250) };
  function drawGridUI() { const g = grid(); $('#gopv').textContent = Math.round(g.op * 100) + '%'; $('#gwv').textContent = g.w + ' px' }
  $('#gop').oninput = e => setGrid({ op: +e.target.value });
  $('#gw').oninput = e => setGrid({ w: +e.target.value });
  $('#gc').oninput = e => setGrid({ c: e.target.value });
  function syncMapPanel() {
    if (!MP.classList.contains('on')) return;
    const g = grid(); $('#gop').value = g.op; $('#gw').value = g.w; $('#gc').value = g.c; drawGridUI();
    $('#msz').classList.toggle('off', !(st.scene && st.scene.img));
    syncScaleUI(board.mapState().s || 1);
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
      await room.set('scenes/main/img', { h: hash, w, ht: h, name: f.name.slice(0, 80) });
      await room.set('scenes/main/map', { x: 0, y: 0, s });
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

  /* ---- panel maestro de módulos (DM) ---- */
  function modsDialog() {
    const w = dialog('Table modules', `<p class="help">Enciende o apaga funciones para esta mesa. Los jugadores ven el cambio al instante.</p>
      <ul class="mods">${MODULES.map(m => `<li class="${m.soon ? 'soon' : ''}"><label class="tg"><input type="checkbox" data-m="${m.id}" ${modOn(st.mods, m.id) ? 'checked' : ''} ${m.soon ? 'disabled' : ''}><span>${esc(m.name)}${m.premium ? ' <em class="pre">premium</em>' : ''}${m.soon ? ' <em>soon</em>' : ''}</span></label><small>${esc(m.es)}</small></li>`).join('')}</ul>
      <section class="ren"><h4>Table name</h4><div class="row2"><input id="rn" maxlength="60" value="${esc(st.meta.name || '')}"><button class="btn" type="button" id="rnok">Save</button></div></section>`);
    w.addEventListener('change', e => { const m = e.target.dataset.m; if (m) room.set('mods/' + m, e.target.checked).catch(er => toast(errMsg(er))) });
    $('#rnok', w).onclick = () => { const n = $('#rn', w).value.trim(); if (n) room.set('meta/name', n).then(() => toast('Nombre guardado')).catch(er => toast(errMsg(er))) };
  }
}

boot();
