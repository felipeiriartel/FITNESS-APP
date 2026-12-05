/**
 * Ilustraciones de platos (las mismas del rediseño). Cada comida conocida recibe la suya
 * por su nombre; si no calza ninguna, se muestra la inicial.
 */
const ILUS = [
  [/tostada|pan (integral )?con palta/, 'il-tostada-palta'],
  [/avena/, 'il-avena-platano'],
  [/batido|prote[ií]na en polvo|whey/, 'il-batido-proteina'],
  [/yogur/, 'il-yogur-granola'],
  [/omelette|tortilla de huevo/, 'il-omelette-verduras'],
  [/huevo/, 'il-baguette-huevo'],
  [/pollo con arroz|pollo, arroz|arroz con pollo/, 'il-pollo-arroz-ensalada'],
  [/wrap|burrito|fajita/, 'il-wrap'],
  [/hamburguesa/, 'il-hamburguesa'],
  [/porotos|lentejas|garbanzos/, 'il-porotos-riendas'],
  [/marraqueta|hallulla|jam[oó]n/, 'il-marraqueta-jamon-queso'],
  [/s[aá]ndwich|sandwich|muffin|queque/, 'il-muffin'],
  [/^t[ée]\b|t[ée] con/, 'il-te'],
  [/caf[ée]/, 'il-cafe-con-leche'],
  [/cazuela|sopa|caldo/, 'il-cazuela'],
  [/pastel de choclo|humita/, 'il-pastel-de-choclo'],
  [/completo|hot ?dog|vienesa/, 'il-completo'],
  [/jugo|n[ée]ctar/, 'il-jugo'],
  [/bebida|coca|lata|gaseosa/, 'il-bebida-lata'],
  [/cerveza|schop/, 'il-cerveza'],
  [/piscola|pisco|ron con/, 'il-piscola'],
];

export function ilustracion(nombre) {
  const n = String(nombre ?? '').toLowerCase();
  if (!n) return null;
  const hit = ILUS.find(([re]) => re.test(n));
  return hit ? `/ilus/${hit[1]}.webp` : null;
}

export const PALTA = '/ilus/palta.webp';
