# Hoja de personaje D&D 3.5

Hoja de personaje interactiva para D&D 3.5. Se abre en el navegador, se instala como app
en PC y Android, funciona sin conexión y guarda los personajes en cada dispositivo.

**Abrir:** https://flack6481.github.io/hoja-dnd35/

## Instalar como app
- **PC (Chrome o Edge):** abre el link y usa el ícono de instalar en la barra de direcciones.
- **Android (Chrome):** abre el link, menú ⋮ → «Agregar a pantalla principal» o «Instalar app».

## Respaldar o pasar personajes
En **Chars → Copia de seguridad**: «Descargar todos (.json)» y luego «Abrir archivo .json…»
en el otro dispositivo.

## Para mantenerlo
- `index.html`, `manifest.webmanifest`, `sw.js`, `icons/`, `dice3d.js` — el sitio publicado
  (`dice3d.js` son los dados 3D; su fuente está en `tools/dice/`).
- `bg/` — fondos del menú del d20: pinturas de dominio público de Wikimedia Commons, ya difuminadas.
  Cada una muestra su autor, título y link a la fuente en la página.
- `tools/build.py` — genera el sitio a partir de la hoja original (versión de Claude):
  `python3 tools/build.py ruta/a/hoja/index.html` y copiar el resultado de `tools/site/` a la raíz.
