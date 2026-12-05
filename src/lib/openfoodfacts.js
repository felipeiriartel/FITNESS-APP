// Consulta de productos envasados en Open Food Facts (base abierta y gratuita).
const CAMPOS = [
  'product_name', 'product_name_es', 'generic_name_es', 'brands', 'quantity',
  'serving_size', 'serving_quantity', 'image_front_small_url', 'nutriments',
].join(',');

const num = (v) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/** Busca un producto por código de barras. Devuelve null si no existe en la base. */
export async function buscarProducto(codigo) {
  const limpio = String(codigo).replace(/\D/g, '');
  if (limpio.length < 6) throw new Error('El código debe tener al menos 6 dígitos.');
  let r;
  try {
    r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${limpio}.json?fields=${CAMPOS}`);
  } catch {
    throw new Error('No se pudo conectar con la base de productos. Revise su conexión.');
  }
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`La base de productos no respondió (HTTP ${r.status}). Intente en un momento.`);
  const data = await r.json();
  if (data.status === 0 || !data.product) return null;
  const p = data.product;
  const n = p.nutriments ?? {};
  let kcal100 = num(n['energy-kcal_100g']);
  if (kcal100 == null && num(n.energy_100g) != null) kcal100 = num(n.energy_100g) / 4.184; // kJ → kcal
  return {
    codigo: limpio,
    nombre: p.product_name_es || p.product_name || p.generic_name_es || 'Producto sin nombre',
    marca: (p.brands || '').split(',')[0].trim(),
    cantidadEnvase: p.quantity || '',
    porcionTexto: p.serving_size || '',
    porcionGramos: num(p.serving_quantity),
    imagen: p.image_front_small_url || null,
    por100: {
      kcal: kcal100,
      proteina: num(n.proteins_100g),
      carbohidratos: num(n.carbohydrates_100g),
      grasas: num(n.fat_100g),
    },
  };
}

/** Tiene al menos las calorías por 100 g/ml. */
export const tieneNutricion = (p) => p?.por100?.kcal != null;

/* ---------------- Búsqueda por nombre (para el buscador de alimentos) ---------------- */
const cacheTexto = new Map();

/** Convierte un producto de Open Food Facts al formato del buscador (valores por 100 g o 100 ml). */
export function productoAAlimento(p) {
  const n = p.nutriments || {};
  let kcal = num(n['energy-kcal_100g']);
  if (kcal == null && num(n.energy_100g) != null) kcal = num(n.energy_100g) / 4.184;
  const nombre = (p.product_name_es || p.product_name || '').trim();
  if (kcal == null || !nombre) return null;
  const cant = String(p.quantity || '');
  const liquido = /\d\s*(ml|cl|l)\b/i.test(cant);
  const medidas = [];
  const porcion = num(p.serving_quantity);
  if (porcion > 0) medidas.push(['porción', porcion]);
  const env = parseFloat(cant.replace(',', '.'));
  if (env > 0 && /\d\s*(g|ml)\b/i.test(cant) && env !== porcion) medidas.push(['envase', env]);
  return {
    nombre,
    marca: (p.brands || '').split(',')[0].trim(),
    kcal, p: num(n.proteins_100g) ?? 0, c: num(n.carbohydrates_100g) ?? 0, g: num(n.fat_100g) ?? 0,
    medidas, u: liquido ? 'ml' : 'g', fuente: 'Open Food Facts', codigo: p.code,
    chile: (p.countries_tags || []).includes('en:chile') ? 1 : 0,
  };
}

/** Busca productos envasados por nombre; los vendidos en Chile primero. */
export async function buscarProductosTexto(q) {
  const clave = q.trim().toLowerCase();
  if (cacheTexto.has(clave)) return cacheTexto.get(clave);
  const campos = 'code,product_name,product_name_es,brands,nutriments,serving_quantity,quantity,countries_tags';
  const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(clave)}&search_simple=1&action=process&json=1&page_size=24&fields=${campos}`;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    const lista = (j.products || []).map(productoAAlimento).filter(Boolean).sort((a, b) => b.chile - a.chile).slice(0, 8);
    cacheTexto.set(clave, lista);
    return lista;
  } finally {
    clearTimeout(t);
  }
}
