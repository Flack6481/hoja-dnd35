# Dados 3D

`dice3d.src.js` es la fuente de `dice3d.js` (three.js 0.187.0 empaquetado en un solo archivo,
sin CDN, para que funcione sin internet). Se carga recién cuando alguien tira un dado en 3D.

Para regenerarlo:
```
npm i esbuild three@0.187.0
npx esbuild dice3d.src.js --bundle --format=iife --global-name=Dice3D --minify --target=es2019 --legal-comments=eof --outfile=dice3d.js
```
`tools/build.py` copia el `dice3d.js` que esté junto al `index.html` de origen.
