// Dados 3D para la hoja D&D 3.5. Se empaqueta con esbuild en ../dice3d.js
// (IIFE, global Dice3D) para que funcione sin internet y sin CDN.
import {
  WebGLRenderer, Scene, PerspectiveCamera, HemisphereLight, DirectionalLight,
  BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial, MeshBasicMaterial,
  CanvasTexture, Vector3, Vector2, Quaternion, Group, EdgesGeometry, LineSegments,
  LineBasicMaterial, PlaneGeometry, Raycaster, Plane, SRGBColorSpace
} from 'three';

const PHI = (1 + Math.sqrt(5)) / 2;
const V = (x, y, z) => new Vector3(x, y, z);
function pm(x, y, z) {
  const o = [];
  for (const a of x ? [x, -x] : [0]) for (const b of y ? [y, -y] : [0]) for (const c of z ? [z, -z] : [0]) o.push(V(a, b, c));
  return o;
}
const cyc = (x, y, z) => [...pm(x, y, z), ...pm(y, z, x), ...pm(z, x, y)];

// Caras a partir de normales: los vértices más lejanos en esa dirección.
function setsFromNormals(verts, normals) {
  return normals.map(n0 => {
    const n = n0.clone().normalize();
    let mx = -Infinity;
    for (const v of verts) mx = Math.max(mx, v.dot(n));
    const s = [];
    verts.forEach((v, i) => { if (v.dot(n) > mx - 1e-6) s.push(i) });
    return s;
  });
}

// Ordena cada cara en sentido antihorario visto desde afuera y calcula su base local.
function buildFaces(verts, sets, edgeUp) {
  return sets.map(set => {
    const pts = set.map(i => verts[i]);
    const c0 = new Vector3();
    pts.forEach(p => c0.add(p));
    c0.divideScalar(pts.length);
    // Poliedros convexos centrados en el origen: el centro de la cara apunta hacia afuera.
    const n = c0.clone().normalize();
    const t = pts[0].clone().sub(c0).normalize();
    const b0 = new Vector3().crossVectors(n, t);
    const ang = p => { const d = p.clone().sub(c0); return Math.atan2(d.dot(b0), d.dot(t)) };
    const ord = set.slice().sort((i, j) => ang(verts[i]) - ang(verts[j]));
    // Normal real del plano.
    const P = ord.map(i => verts[i]);
    const nn = new Vector3().crossVectors(P[1].clone().sub(P[0]), P[2].clone().sub(P[0])).normalize();
    if (nn.dot(c0) < 0) nn.negate();
    // Centro por área (importa en las cometas del d10).
    const c = new Vector3(); let A = 0;
    for (let i = 1; i < P.length - 1; i++) {
      const a = P[0], b = P[i], d = P[i + 1];
      const ar = new Vector3().crossVectors(b.clone().sub(a), d.clone().sub(a)).length() / 2;
      c.add(a.clone().add(b).add(d).multiplyScalar(ar / 3)); A += ar;
    }
    c.divideScalar(A);
    // Eje "arriba" del número: hacia el vértice más lejano (d10: la punta), o hacia una arista (d6).
    let far = P[0], fd = -1;
    for (const p of P) { const d = p.distanceTo(c); if (d > fd + 1e-9) { fd = d; far = p } }
    let up = edgeUp ? P[0].clone().add(P[1]).multiplyScalar(.5).sub(c) : far.clone().sub(c);
    up.sub(nn.clone().multiplyScalar(up.dot(nn))).normalize();
    const right = new Vector3().crossVectors(up, nn).normalize();
    return { idx: ord, n: nn, c, up, right };
  });
}

function shape(sides) {
  let verts, sets, edgeUp = false;
  if (sides === 4) {
    verts = [V(1, 1, 1), V(-1, -1, 1), V(-1, 1, -1), V(1, -1, -1)];
    sets = setsFromNormals(verts, verts.map(v => v.clone().negate()));
  } else if (sides === 6) {
    verts = pm(1, 1, 1); sets = setsFromNormals(verts, cyc(1, 0, 0)); edgeUp = true;
  } else if (sides === 8) {
    verts = cyc(1, 0, 0); sets = setsFromNormals(verts, pm(1, 1, 1));
  } else if (sides === 12) {
    verts = [...pm(1, 1, 1), ...cyc(0, 1 / PHI, PHI)]; sets = setsFromNormals(verts, cyc(0, PHI, 1));
  } else if (sides === 20) {
    verts = cyc(0, 1, PHI); sets = setsFromNormals(verts, [...pm(1, 1, 1), ...cyc(0, PHI, 1 / PHI)]);
  } else if (sides === 10) {
    const h = 0.10557280900008409;
    verts = [V(0, 1, 0), V(0, -1, 0)];
    for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5; verts.push(V(Math.cos(a), i % 2 ? -h : h, Math.sin(a))) }
    const r = i => 2 + (i % 10);
    sets = [];
    for (let i = 0; i < 10; i += 2) sets.push([0, r(i), r(i + 1), r(i + 2)]);
    for (let i = 1; i < 10; i += 2) sets.push([1, r(i), r(i + 1), r(i + 2)]);
  } else throw new Error('dado no soportado: d' + sides);
  let R = 0; verts.forEach(v => R = Math.max(R, v.length()));
  verts = verts.map(v => v.clone().divideScalar(R));
  const faces = buildFaces(verts, sets, edgeUp);
  return { sides, verts, faces };
}

// Números: caras opuestas suman N+1. En el d4 el número va en cada vértice.
function label(sh) {
  const { faces, verts, sides } = sh;
  if (sides === 4) { verts.forEach((v, i) => v.val = i + 1); return }
  let k = 1;
  faces.forEach(f => {
    if (f.val) return;
    f.val = k;
    const op = faces.find(g => !g.val && g.n.dot(f.n) < -0.999);
    if (op) op.val = sides + 1 - k;
    k++;
  });
}

const THEMES = {
  dark: { body: '#4a2380', body2: '#2a1248', ink: '#f6d888', edge: 0xd8b46a },
  light: { body: '#7d1f2c', body2: '#4d0f19', ink: '#fbf1dc', edge: 0xe0bd72 }
};
const FONT = '"Alegreya SC","Alegreya",Georgia,serif';

const cache = new Map();
function dieAsset(sides, theme) {
  const key = sides + theme;
  if (cache.has(key)) return cache.get(key);
  const sh = shape(sides); label(sh);
  const th = THEMES[theme] || THEMES.dark;
  const N = sh.faces.length, cols = Math.ceil(Math.sqrt(N)), rows = Math.ceil(N / cols), C = 128;
  const cv = document.createElement('canvas'); cv.width = cols * C; cv.height = rows * C;
  const g = cv.getContext('2d');
  g.fillStyle = th.body; g.fillRect(0, 0, cv.width, cv.height);
  // Radio común para mapear todas las caras con la misma escala.
  let R = 0;
  sh.faces.forEach(f => f.idx.forEach(i => R = Math.max(R, sh.verts[i].distanceTo(f.c))));
  const S = (C / 2) * 0.96 / R; // px por unidad
  const pos = [], nor = [], uv = [];
  sh.faces.forEach((f, fi) => {
    const col = fi % cols, row = Math.floor(fi / cols), cx = col * C + C / 2, cy = row * C + C / 2;
    const loc = p => { const d = p.clone().sub(f.c); return [d.dot(f.right), d.dot(f.up)] };
    // Fondo de la cara con leve brillo al centro.
    const gr = g.createRadialGradient(cx, cy - C * .08, C * .05, cx, cy, C * .62);
    gr.addColorStop(0, th.body); gr.addColorStop(1, th.body2);
    g.fillStyle = gr; g.fillRect(col * C, row * C, C, C);
    g.fillStyle = th.ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 3; g.shadowOffsetY = 1;
    // Radio interior aproximado de la cara (en px) para el tamaño de letra.
    const P2 = f.idx.map(i => loc(sh.verts[i]));
    let rin = Infinity;
    for (let i = 0; i < P2.length; i++) {
      const a = P2[i], b = P2[(i + 1) % P2.length];
      const ex = b[0] - a[0], ey = b[1] - a[1];
      const d = Math.abs(a[0] * ey - a[1] * ex) / Math.hypot(ex, ey);
      rin = Math.min(rin, d);
    }
    const rpx = rin * S;
    if (sides === 4) {
      f.idx.forEach(i => {
        const [x, y] = loc(sh.verts[i]);
        const L = Math.hypot(x, y);
        g.save();
        g.translate(cx + x / L * rpx * 1.15, cy - y / L * rpx * 1.15);
        g.rotate(Math.atan2(x, y));
        g.font = `800 ${Math.round(rpx * 0.95)}px ${FONT}`;
        g.fillText(String(sh.verts[i].val), 0, 0);
        g.restore();
      });
    } else {
      const fs = Math.round(rpx * (sides === 6 ? 1.05 : sides === 10 ? 0.95 : 1.12) * (f.val >= 10 ? 0.82 : 1));
      g.font = `800 ${fs}px ${FONT}`;
      const ty = sides === 10 ? cy + rpx * 0.1 : cy;
      g.fillText(String(f.val), cx, ty + fs * 0.04);
      if (sides > 6 && (f.val === 6 || f.val === 9)) {
        g.shadowBlur = 0; g.fillRect(cx - fs * .22, ty + fs * .42, fs * .44, Math.max(2, fs * .07));
      }
    }
    g.shadowColor = 'transparent';
    // Triángulos en abanico con UV proyectada al plano de la cara.
    const toUV = p => { const [x, y] = loc(p); return [(cx + x * S) / cv.width, 1 - (cy - y * S) / cv.height] };
    const P = f.idx.map(i => sh.verts[i]);
    for (let i = 1; i < P.length - 1; i++) for (const p of [P[0], P[i], P[i + 1]]) {
      pos.push(p.x, p.y, p.z); nor.push(f.n.x, f.n.y, f.n.z); uv.push(...toUV(p));
    }
  });
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  const tex = new CanvasTexture(cv); tex.colorSpace = SRGBColorSpace; tex.anisotropy = 4;
  const mat = new MeshStandardMaterial({ map: tex, roughness: .4, metalness: .08 });
  const edges = new EdgesGeometry(geo, 10);
  const emat = new LineBasicMaterial({ color: th.edge, transparent: true, opacity: .9 });
  // Inradio (altura de reposo) y dirección "arriba" para cada valor.
  let inr = Infinity; sh.faces.forEach(f => inr = Math.min(inr, f.c.dot(f.n)));
  const up = {};
  if (sides === 4) sh.verts.forEach(v => up[v.val] = v.clone().normalize());
  else sh.faces.forEach(f => up[f.val] = f.n.clone());
  const a = { sh, geo, mat, edges, emat, inr, up, size: { 4: 1.2, 6: .92, 8: 1.02, 10: 1, 12: 1, 20: 1.06 }[sides] };
  cache.set(key, a);
  return a;
}

let R = null; // estado del renderizador
function shadowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(.55, 'rgba(0,0,0,.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
}
function init() {
  if (R) return R;
  const canvas = document.createElement('canvas');
  canvas.id = 'dice3d';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:45;opacity:0;transition:opacity .45s ease';
  document.body.appendChild(canvas);
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 1, 400);
  camera.position.set(0, 40, 14); camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  scene.add(new HemisphereLight(0xfff3dc, 0x3a2350, 1.9));
  const dl = new DirectionalLight(0xffffff, 2.4); dl.position.set(-8, 22, 12); scene.add(dl);
  const dl2 = new DirectionalLight(0xc9a0ff, .6); dl2.position.set(10, 8, -6); scene.add(dl2);
  // shPool: sombras reutilizables. Si se desechan, three.js borra su shader y lo recompila en cada tirada.
  R = { canvas, renderer, scene, camera, dice: [], raf: 0, done: null, shTex: shadowTex(), shGeo: new PlaneGeometry(1, 1), shPool: [], sized: false, compiled: false, cP: null, wait: false, tok: 0 };
  // Hasta la primera tirada el lienzo queda en 1×1: precargar no reserva memoria de video de pantalla completa.
  const rs = () => {
    if (!R.sized) return;
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    if (R.dice.length && !R.raf && !R.wait) renderer.render(scene, camera);
  };
  R.rs = rs;
  renderer.setSize(1, 1, false);
  addEventListener('resize', rs);
  return R;
}
function shMesh() {
  const m = R.shPool.pop();
  if (m) return m;
  const s = new Mesh(R.shGeo, new MeshBasicMaterial({ map: R.shTex, transparent: true, depthWrite: false }));
  s.rotation.x = -Math.PI / 2;
  return s;
}
// Compila los shaders una sola vez y sin congelar la página (KHR_parallel_shader_compile cuando existe).
function compile(obj) {
  if (R.compiled) return Promise.resolve();
  if (!R.cP) R.cP = R.renderer.compileAsync(obj, R.camera, R.scene).then(() => { R.compiled = true }, () => { R.cP = null });
  return R.cP;
}
const ray = new Raycaster(), plane = new Plane(V(0, 1, 0), 0);
function toWorld(x, y) {
  ray.setFromCamera(new Vector2(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1), R.camera);
  const p = new Vector3(); ray.ray.intersectPlane(plane, p); return p;
}
function toScreen(v) { const p = v.clone().project(R.camera); return { x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight } }
const rnd = (a, b) => a + Math.random() * (b - a);
function randAxis() { const v = V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)); return v.lengthSq() < 1e-3 ? V(1, 0, 0) : v.normalize() }

function clearNow() {
  if (!R) return;
  cancelAnimationFrame(R.raf); R.raf = 0; R.wait = false; R.tok++;
  R.dice.forEach(d => { R.scene.remove(d.g); R.scene.remove(d.sh); R.shPool.push(d.sh) });
  R.dice = [];
  R.renderer.render(R.scene, R.camera);
}

let SUP = null;
export function supported() {
  if (R) return true;
  if (SUP !== null) return SUP;
  try {
    const c = document.createElement('canvas');
    const gl = window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'));
    SUP = !!gl;
    const lc = gl && gl.getExtension('WEBGL_lose_context'); if (lc) lc.loseContext();
  } catch (e) { SUP = false }
  return SUP;
}

// Deja todo listo en ratos libres (al acercarse a un botón de tirar): renderizador, shaders y texturas.
const idle = f => window.requestIdleCallback ? requestIdleCallback(f, { timeout: 800 }) : setTimeout(f, 40);
const warmed = new Set();
export function prewarm(theme) {
  const th = theme === 'light' ? 'light' : 'dark';
  if (warmed.has(th) || !supported()) return;
  warmed.add(th);
  const todo = [20, 6, 8, 10, 4, 12];
  const next = () => {
    try {
      if (R && R.raf) return idle(next); // no quitarle tiempo a una tirada en curso
      if (!R) { init(); return idle(next) }
      if (!R.compiled) {
        if (!R.cP) {
          const A = dieAsset(20, th), g = new Group(), sh = shMesh();
          g.add(new Mesh(A.geo, A.mat), new LineSegments(A.edges, A.emat), sh);
          compile(g).then(() => { R.shPool.push(sh); idle(next) });
        }
        return;
      }
      const n = todo.shift();
      if (n == null) return;
      R.renderer.initTexture(dieAsset(n, th).mat.map);
      if (n === 20) R.renderer.initTexture(R.shTex);
      idle(next);
    } catch (e) { }
  };
  idle(next);
}

// list: [{sides, value}], opts: {from:{x,y}, theme:'dark'|'light', area:{x0,x1,y0,y1} en px}
export function roll(list, opts = {}) {
  init(); clearNow();
  const { canvas, scene, camera, renderer } = R;
  if (!R.sized) { R.sized = true; R.rs() }
  clearTimeout(R.fadeT); canvas.style.transition = 'none'; canvas.style.opacity = '1';
  void canvas.offsetWidth; canvas.style.transition = 'opacity .45s ease';
  const W = innerWidth, H = innerHeight;
  const ar = opts.area || { x0: W * .3, x1: W * .7, y0: H * .32, y1: H * .68 };
  const cx = (ar.x0 + ar.x1) / 2, cy = (ar.y0 + ar.y1) / 2;
  const wpp = toWorld(cx, cy).distanceTo(toWorld(cx + 100, cy)) / 100;
  const rpx = Math.max(30, Math.min(44, Math.min(W, H) * .056));
  const theme = opts.theme === 'light' ? 'light' : 'dark';
  const from = opts.from || { x: W - 60, y: H / 2 };
  const ends = [];
  list.forEach(() => {
    let best = null, bd = -1;
    for (let t = 0; t < 40; t++) {
      const p = { x: rnd(ar.x0, ar.x1), y: rnd(ar.y0, ar.y1) };
      const d = ends.length ? Math.min(...ends.map(e => Math.hypot(e.x - p.x, e.y - p.y))) : 1e9;
      if (d > rpx * 2.7) { best = p; break }
      if (d > bd) { bd = d; best = p }
    }
    ends.push(best);
  });
  const texs = new Set([R.shTex]);
  list.forEach((it, k) => {
    const A = dieAsset(it.sides, theme);
    texs.add(A.mat.map);
    const s = rpx * wpp * A.size;
    const g = new Group();
    const m = new Mesh(A.geo, A.mat); g.add(m);
    const e = new LineSegments(A.edges, A.emat); e.scale.setScalar(1.003); g.add(e);
    g.scale.setScalar(s);
    const sh = shMesh();
    sh.position.y = .01;
    scene.add(sh); scene.add(g);
    const p1 = toWorld(ends[k].x, ends[k].y);
    const p0 = toWorld(from.x + 30, from.y + (k - (list.length - 1) / 2) * rpx * .9);
    const upv = A.up[it.value] || A.up[1];
    const qT = new Quaternion().setFromAxisAngle(V(0, 1, 0), rnd(0, Math.PI * 2)).multiply(new Quaternion().setFromUnitVectors(upv, V(0, 1, 0)));
    const dir = p1.clone().sub(p0).setY(0).normalize();
    const ax1 = new Vector3().crossVectors(V(0, 1, 0), dir).normalize();
    R.dice.push({
      g, sh, p0, p1, qT, ax1, A1: rnd(5, 8) * Math.PI, ax2: randAxis(), A2: rnd(1.5, 3.5) * Math.PI,
      rest: A.inr * s, s, so: theme === 'light' ? .5 : .8, Hh: rnd(7, 9) * rpx * wpp, delay: k * 70 + rnd(0, 60), dur: rnd(1250, 1650), verts: A.sh.verts
    });
  });
  texs.forEach(t => renderer.initTexture(t));
  const q1 = new Quaternion(), q2 = new Quaternion(), tv = new Vector3();
  const end = Math.max(...R.dice.map(d => d.delay + d.dur));
  const tok = ++R.tok;
  R.wait = true;
  return compile(scene).then(() => new Promise(res => {
    if (tok !== R.tok) return res([]);
    R.wait = false;
    R.done = res;
    // El reloj parte en el primer cuadro: si ese cuadro tarda, no se salta el comienzo del lanzamiento.
    let t0 = -1;
    const step = now => {
      if (t0 < 0) t0 = now;
      const t = now - t0;
      for (const d of R.dice) {
        const u = Math.max(0, Math.min(1, (t - d.delay) / d.dur));
        d.g.visible = d.sh.visible = t >= d.delay;
        const e = 1 - Math.pow(1 - u, 3);
        d.g.position.lerpVectors(d.p0, d.p1, e);
        const k = Math.pow(1 - Math.min(1, u / .92), 2.2);
        q1.setFromAxisAngle(d.ax1, d.A1 * k); q2.setFromAxisAngle(d.ax2, d.A2 * k);
        d.g.quaternion.copy(q1).multiply(q2).multiply(d.qT);
        // Que nunca atraviese la mesa: el vértice más bajo queda sobre y=0.
        let mn = 0;
        for (const v of d.verts) { tv.copy(v).applyQuaternion(d.g.quaternion); if (tv.y < mn) mn = tv.y }
        const lift = -mn * d.s;
        const bounce = d.Hh * Math.pow(1 - u, 2) * Math.abs(Math.cos(3.5 * Math.PI * u));
        const y = Math.max(lift, d.rest) + bounce;
        d.g.position.y = u >= 1 ? d.rest : y;
        const hh = Math.max(0, d.g.position.y - d.rest) / d.Hh;
        d.sh.position.set(d.g.position.x, .01, d.g.position.z);
        d.sh.scale.setScalar(d.s * 2.15 * (1 + hh * .7));
        d.sh.material.opacity = d.so * (1 - hh * .6);
      }
      renderer.render(scene, camera);
      if (t < end + 30) R.raf = requestAnimationFrame(step);
      else { R.raf = 0; const pos = R.dice.map(d => toScreen(d.g.position)); R.done = null; res(pos) }
    };
    R.raf = requestAnimationFrame(step);
  }));
}

export function fade(ms = 450) {
  if (!R) return;
  R.canvas.style.opacity = '0';
  clearTimeout(R.fadeT);
  R.fadeT = setTimeout(() => { clearNow() }, ms);
}
export function clear() { if (R) { R.canvas.style.opacity = '0'; clearNow() } }
// Para pruebas: dibuja un cuadro en un instante dado de la animación.
export function _debug() { return { R, dieAsset, shape, label } }
