// Planes: qué niveles de funciones trae cada uno.
// Cada módulo (modules.js) dice su nivel con `tier`: 'basic' o 'premium'.
// Mientras se decide qué será de pago, UNLOCK_ALL deja todo abierto para todos.
//
// Para cobrar de verdad más adelante, el plan NO puede decidirse en el navegador (cualquiera
// podría cambiar este archivo en su copia). La idea es que un servidor de pagos escriba
// plans/<uid del DM> en la base de datos, las reglas impidan que nadie más lo escriba,
// y las reglas de cada función premium revisen ese plan. Aquí solo se lee.
export const UNLOCK_ALL = true;

export const TIERS = {
  basic: { name: 'Basic', es: 'Incluido para todos' },
  premium: { name: 'Premium', es: 'Función de pago (por ahora abierta mientras se prueba)' }
};

export const PLANS = {
  free: { name: 'Free', tiers: ['basic'] },
  premium: { name: 'Premium', tiers: ['basic', 'premium'] }
};

// plan: el plan del DM dueño de la mesa ('free' si no se sabe).
export function entitled(mod, plan) {
  if (UNLOCK_ALL) return true;
  const p = PLANS[plan] || PLANS.free;
  return p.tiers.includes((mod && mod.tier) || 'basic');
}
