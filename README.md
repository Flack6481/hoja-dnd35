# Hoja de personaje D&D 3.5 (versión independiente)

Versión de la hoja que no depende de Claude: se publica en GitHub Pages, se instala
como app en PC y Android, funciona sin conexión y guarda los personajes en cada dispositivo.

## Estructura
- `build.py` — genera `site/` a partir de `../hoja-dnd/index.html` (la versión de Claude).
- `static/` — manifest e íconos.
- `sw.template.js` — service worker (la versión se pone sola en cada build).
- `site/` — lo que se publica (es la raíz del repositorio de GitHub Pages).

## Llevar mejoras de la hoja a esta versión
```
python3 build.py
```
y subir el contenido de `site/` al repositorio. Si un parche ya no encuentra su ancla
(porque la hoja cambió mucho), el script se detiene y dice cuál ajustar.

## Datos de los usuarios
Cada persona guarda en su navegador (localStorage, clave `dnd35-hoja-v1`).
En «Chars → Copia de seguridad» pueden descargar/abrir archivos `.json`.
