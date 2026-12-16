// Panel maestro: cada función opcional es un módulo que el DM enciende o apaga por mesa.
// premium: para marcar más adelante los que serían de pago. soon: aún no construido.
export const MODULES = [
  { id: 'dice3d', name: 'Shared 3D dice', es: 'Las tiradas se animan en 3D en la pantalla de todos.', def: true },
  { id: 'ruler', name: 'Measure', es: 'Regla para medir distancias en pies (diagonales 5 y 10 ft, regla 3.5).', def: true },
  { id: 'arrow', name: 'Move arrow', es: 'Al arrastrar un token aparece una flecha con la distancia en pies.', def: true },
  { id: 'ping', name: 'Ping', es: 'Marcar un punto del mapa con un destello que ven todos (tecla P).', def: true },
  { id: 'dmview', name: 'DM view', es: 'El DM puede hacer que los jugadores vean lo que él encuadra.', def: true },
  { id: 'fog', name: 'Fog of war', es: 'El DM tapa y destapa zonas del mapa.', def: true },
  { id: 'hp', name: 'HP bars', es: 'Barra de vida sobre los tokens; cada uno elige qué ven los demás.', def: true },
  { id: 'monsters', name: 'Monsters', es: 'Monstruos del bestiario (o tuyos) con ficha editable y ataques que se tiran.', def: true },
  { id: 'hoja', name: 'Character panel', es: 'Panel lateral con la hoja de cada jugador: tiradas de su personaje y vida enlazada a su token.', def: true },
  { id: 'vision', name: 'Vision', es: 'Cada jugador ve solo un círculo alrededor de su token.', soon: true, premium: true }
];
export const modOn = (mods, id) => { const m = MODULES.find(x => x.id === id); if (!m || m.soon) return false; return mods && id in mods ? !!mods[id] : m.def };
