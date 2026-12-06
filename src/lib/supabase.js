import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY;

export const configOk = Boolean(url && key);
export const supabase = configOk ? createClient(url, key) : null;

/**
 * Lee las filas de una tabla del usuario, en páginas de 1000.
 * Con `rango` ({ desde, hasta }, fechas YYYY-MM-DD) trae solo esos días de log_date (hasta es exclusivo).
 */
export async function fetchAll(table, columns, order = 'log_date', rango = null) {
  const rows = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    let q = supabase.from(table).select(columns);
    if (rango?.desde) q = q.gte('log_date', rango.desde);
    if (rango?.hasta) q = q.lt('log_date', rango.hasta);
    const { data, error } = await q
      .order(order, { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + size - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < size) break;
  }
  return rows;
}

/** Extrae un mensaje legible de un error de Supabase o de una función. */
export async function mensajeError(error) {
  if (!error) return 'Error desconocido.';
  try {
    if (error.context && typeof error.context.json === 'function') {
      const body = await error.context.json();
      if (body?.error) return body.error;
    }
  } catch {
    /* sin cuerpo JSON */
  }
  return error.message || String(error);
}
