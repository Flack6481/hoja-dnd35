#!/usr/bin/env python3
"""Genera la versión independiente (GitHub Pages) de la hoja D&D 3.5.

Toma ../hoja-dnd/index.html (la versión que vive en Claude) y produce site/:
  - quita la sincronización con Claude (claude.use); guarda solo en el navegador
  - agrega exportar / importar personajes como archivo .json
  - agrega manifest, íconos y service worker (instalable, funciona sin conexión)

Para llevar mejoras futuras: vuelve a correr `python3 build.py` y sube site/.
Si un parche ya no encuentra su ancla, el script se detiene y dice cuál.
"""
import hashlib, json, re, shutil, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE.parent / "hoja-dnd" / "index.html"
OUT = HERE / "site"  # luego se copia a la raíz del repo

html = SRC.read_text(encoding="utf-8")


def patch(old, new, *, regex=False, count=1):
    global html
    if regex:
        html, n = re.subn(old, lambda m: new, html, count=count, flags=re.S)
    else:
        n = html.count(old)
        html = html.replace(old, new, count)
    if n == 0:
        sys.exit(f"ERROR: no encontré el ancla del parche:\n  {old[:120]}")


# 0) Menú del d20: botón a la mesa virtual (/mesa/), que vive en este mismo sitio y abre
#    dentro de la app instalada. Solo en esta versión: en Claude no existe la mesa.
patch(
    "<h1>¿A dónde vamos?</h1></div>",
    '<h1>¿A dónde vamos?</h1><a class="btn hmesa" href="mesa/" title="Mesa virtual online: mapa, tokens y dados compartidos con tu grupo">'
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">'
    '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/></svg>Virtual table</a></div>',
)
patch(
    "</style>\n</head>",
    ".hmesa{margin-top:10px;pointer-events:auto;box-shadow:0 4px 16px rgba(0,0,0,.18)}"
    ".hmesa svg{width:20px;height:20px}"
    "@media(max-width:760px){.hmesa{margin-top:8px;min-height:36px}}\n</style>\n</head>",
)

# 1) <head>: quitar metadato de Claude, agregar PWA
patch(r'<meta name="claude:search"[^>]*>\n?', "", regex=True)
patch(
    "<title>",
    '<link rel="manifest" href="manifest.webmanifest">\n'
    '<meta name="theme-color" content="#0c0a11">\n'
    '<meta name="mobile-web-app-capable" content="yes">\n'
    '<meta name="apple-mobile-web-app-capable" content="yes">\n'
    '<link rel="icon" href="icons/icon-192.png">\n'
    '<link rel="apple-touch-icon" href="icons/icon-192.png">\n'
    "<title>",
)

# 2) Lista de personajes: aviso de dónde se guarda + botones de archivo
patch(
    "Se guardan en este navegador.",
    "Se guardan solo en este dispositivo. Usa «Copia de seguridad» para respaldarlos o pasarlos a otro equipo.",
)
patch(
    '<button class="btn g" data-a="exp">Copiar personaje abierto</button>',
    '<button class="btn" data-a="xexp">Descargar personaje abierto (.json)</button>'
    '<button class="btn" data-a="xexpall">Descargar todo, con la campaña (.json)</button>'
    '<button class="btn" data-a="ximp">Abrir archivo .json…</button>'
    '<input type="file" id="ximpf" accept=".json,application/json" multiple hidden>'
    '</div><p class="small" style="margin:10px 0 4px">O como texto:</p><div class="bar">'
    '<button class="btn g" data-a="exp">Copiar personaje abierto</button>',
)

patch(
    "Copia el personaje abierto como texto, o pega uno para importarlo como personaje nuevo.",
    "Descarga tus personajes como archivo para respaldarlos o pasarlos a otro equipo (PC o celular). "
    "Al abrir un archivo se agregan aquí; si ya existía el mismo personaje, se actualiza.",
)

# 3) Reemplazar la sincronización con Claude por: archivos + service worker
STANDALONE_JS = r"""
const xname=c=>(String(c.name||'personaje').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^\w-]+/g,'_').replace(/^_+|_+$/g,'')||'personaje');
function xdl(obj,fn){const u=URL.createObjectURL(new Blob([JSON.stringify(obj,null,1)],{type:'application/json'}));const a=document.createElement('a');a.href=u;a.download=fn;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),4000)}
function xadd(n){if(!n||typeof n!=='object'||!n.classes||!n.ab)throw 0;n=fix(n);if(!n.id)n.id=uid();delete n.sample;
 const ex=CH[n.id];if(ex&&(ex.upd||0)>(n.upd||0)){n.id=uid();n.name=(n.name||'')+' (importado)'}
 CH[n.id]=n;pend.add(n.id);return n.id}
async function ximport(files){let ok=0,bad=0,last=null,camp='';
 for(const f of files){try{const d=JSON.parse(await f.text());if(d&&d.img&&typeof d.img==='object'&&!Array.isArray(d.img)){for(const k in d.img){const v=d.img[k];if(v&&typeof v.d==='string'&&(!MIMG[k]||(MIMG[k].upd||0)<(v.upd||0)))MIMG[k]={d:v.d,upd:v.upd||0}}persistImg()}if(d&&d.camp&&typeof d.camp==='object'&&!Array.isArray(d.camp)){if((d.camp.upd||0)>=(CP.upd||0)){CP=fixCP(d.camp);persistCP();camp=' Campaña actualizada (bestiario, grupo y diario).'}else camp=' La campaña de este equipo es más nueva, así que la dejé como estaba.';if(!Array.isArray(d.chars)||!d.chars.length){if(view==='inicio'||HV[view])render();continue}}const list=Array.isArray(d)?d:(d&&Array.isArray(d.chars)?d.chars:[d]);for(const c of list){try{last=xadd(c);ok++}catch(e){bad++}}}catch(e){bad++}}
 if(last){const s=Object.values(CH).filter(c=>c.sample);if(s.length&&Object.keys(CH).length>s.length)s.forEach(c=>delete CH[c.id]);cur=last;persist();render()}
 if(camp&&!last&&(view==='inicio'||HV[view]))render();toast(ok?(ok===1?'Personaje importado':ok+' personajes importados')+(bad?' ('+bad+' con error)':'')+camp:camp?camp.trim():'Ese archivo no tiene personajes válidos')}
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(!b)return;const a=b.dataset.a;
 if(a==='xexp'){const c=C();xdl(c,xname(c)+'.dnd35.json');toast('Descargado')}
 else if(a==='xexpall'){const all=Object.values(CH).filter(c=>!c.sample);if(!all.length&&!CP.upd)return toast('No hay personajes ni campaña propios todavía');xdl({app:'dnd35-hoja',ver:1,date:new Date().toISOString(),chars:all,camp:CP,img:MIMG},'personajes-dnd35-'+new Date().toISOString().slice(0,10)+'.json');toast('Descargados '+all.length)}
 else if(a==='ximp'){const f=$('#ximpf');if(f){f.value='';f.click()}}});
document.addEventListener('change',e=>{if(e.target.id==='ximpf'&&e.target.files.length)ximport([...e.target.files])});
document.addEventListener('dragover',e=>{if(e.dataTransfer&&[...e.dataTransfer.types].includes('Files'))e.preventDefault()});
document.addEventListener('drop',e=>{const fs=[...(e.dataTransfer?e.dataTransfer.files:[])].filter(f=>/\.json$/i.test(f.name));if(fs.length){e.preventDefault();ximport(fs)}});
try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist()}catch(e){}
// Deja listo el resumen de personajes para la mesa virtual (/mesa/) al abrir la hoja.
setTimeout(()=>{try{persist()}catch(e){}},400);
if('serviceWorker'in navigator&&location.protocol!=='file:')addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));
"""
patch(
    r"\(async\(\)=>\{try\{if\(!window\.claude.*?catch\(e\)\{st\('Guardado aquí'\)\}\}\)\(\);",
    STANDALONE_JS.strip(),
    regex=True,
)

if "claude.use" in html:
    sys.exit("ERROR: todavía queda una referencia a claude.use")

# ---- escribir site/
if OUT.exists():
    shutil.rmtree(OUT)
(OUT / "icons").mkdir(parents=True)
(OUT / "index.html").write_text(html, encoding="utf-8")
for f in (HERE / "static").iterdir():
    if f.is_file():
        shutil.copy(f, OUT / f.name)
for f in (HERE / "static" / "icons").iterdir():
    shutil.copy(f, OUT / "icons" / f.name)
(OUT / ".nojekyll").write_text("")
# Dados 3D (three.js empaquetado, sin CDN): se carga al primer lanzamiento en 3D.
DICE = SRC.parent / "dice3d.js"
if not DICE.exists():
    sys.exit("ERROR: falta dice3d.js junto a index.html (se genera desde hoja-dnd/src/dice3d.src.js)")
shutil.copy(DICE, OUT / "dice3d.js")
# Lista de spells del SRD: se carga al usar el buscador de spells.
SPELLS = SRC.parent / "spells35.js"
if not SPELLS.exists():
    sys.exit("ERROR: falta spells35.js junto a index.html")
shutil.copy(SPELLS, OUT / "spells35.js")
# Bestiario (monstruos del SRD + índice de dandwiki) y referencias de reglas: se cargan al abrir el inicio.
EXTRA = []
for name in ("monsters35.js", "ref35.js", "feats35.js"):
    f = SRC.parent / name
    if not f.exists():
        sys.exit(f"ERROR: falta {name} junto a index.html")
    shutil.copy(f, OUT / name)
    EXTRA.append(f.read_bytes())

# Fondos del menú del d20: pinturas de dominio público (Wikimedia Commons), ya difuminadas.
BGDIR = SRC.parent / "bg"
BG = sorted(BGDIR.glob("*.jpg")) if BGDIR.exists() else []
if BG:
    (OUT / "bg").mkdir()
for f in BG:
    shutil.copy(f, OUT / "bg" / f.name)
    EXTRA.append(f.read_bytes())

ver = hashlib.sha256(html.encode() + DICE.read_bytes() + SPELLS.read_bytes() + b"".join(EXTRA)).hexdigest()[:10]
bg_shell = "".join(f", './bg/{f.name}'" for f in BG)
sw = (HERE / "sw.template.js").read_text(encoding="utf-8").replace("__VERSION__", ver).replace("__BG__", bg_shell)
(OUT / "sw.js").write_text(sw, encoding="utf-8")
print(f"OK: site/ generado desde {SRC.name} (versión {ver})")
