// Panel maestro: cada función opcional es un módulo que el DM enciende o apaga por mesa.
// tier: 'basic' o 'premium' (ver plans.js). soon: aún no construido. def: encendido por defecto.
import { entitled } from './plans.js';

export const MODULES = [
  { id: 'dice3d', tier: 'basic', name: 'Shared 3D dice', es: 'Las tiradas se animan en 3D en la pantalla de todos.', def: true },
  { id: 'ruler', tier: 'basic', name: 'Measure', es: 'Regla para medir distancias en pies (diagonales 5 y 10 ft, regla 3.5).', def: true },
  { id: 'arrow', tier: 'basic', name: 'Move arrow', es: 'Al arrastrar un token aparece una flecha con la distancia en pies.', def: true },
  { id: 'ping', tier: 'basic', name: 'Ping', es: 'Marcar un punto del mapa con un destello que ven todos (tecla P).', def: true },
  { id: 'dmview', tier: 'basic', name: 'DM view', es: 'El DM puede hacer que los jugadores vean lo que él encuadra.', def: true },
  { id: 'fog', tier: 'basic', name: 'Fog of war', es: 'El DM tapa y destapa zonas del mapa.', def: true },
  { id: 'hp', tier: 'basic', name: 'HP bars', es: 'Barra de vida sobre los tokens; cada uno elige qué ven los demás.', def: true },
  { id: 'monsters', tier: 'basic', name: 'Monsters', es: 'Monstruos del bestiario (o tuyos) con ficha editable y ataques que se tiran.', def: true },
  { id: 'hoja', tier: 'basic', name: 'Character panel', es: 'Panel lateral con la hoja de cada jugador: tiradas de su personaje y vida enlazada a su token.', def: true },
  { id: 'vision', tier: 'premium', name: 'Vision', es: 'Cada jugador ve solo un círculo alrededor de su token. El radio se elige por escena (Map) y por token (antorcha, darkvision).', def: false }
];

export const modById = id => MODULES.find(x => x.id === id);
// Encendido = existe, ya está construido, el plan lo permite y el DM no lo apagó.
export const modOn = (mods, id, plan) => {
  const m = modById(id); if (!m || m.soon || !entitled(m, plan)) return false;
  return mods && id in mods ? !!mods[id] : m.def;
};
