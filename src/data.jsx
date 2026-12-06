import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { fetchAll, supabase } from './lib/supabase.js';
import { calcularMetas, construirContexto, estadoDia } from './lib/calc.js';
import { addDays, todayISO } from './lib/dates.js';
import { cargarCerrados, cerrarDia, configurarHorarios } from './lib/preferencias.js';

const Ctx = createContext(null);
export const useData = () => useContext(Ctx);

const vacio = { profile: null, weights: [], meals: [], exercises: [], water: [], favorites: [], cerrados: new Set(), desde: null, inicio: null };

// Al abrir se cargan solo los últimos DIAS_INICIALES días de comidas, ejercicio y agua (el peso se carga
// completo porque es liviano y lo usan los gráficos). Los días más antiguos se piden al ir a verlos.
export const DIAS_INICIALES = 90;
const COLS = {
  meals: 'id,log_date,kcal,protein_g,carbs_g,fat_g',
  exercise_logs: 'id,log_date,exercise_type,duration_min,intensity,kcal_est,description',
  water_logs: 'id,log_date,ml,created_at',
};

/* Copia de los últimos datos en este teléfono: la app se muestra al tiro y se actualiza por detrás. */
const claveCache = (userId) => `comidia_datos_v1_${userId}`;
function leerCache(userId) {
  try {
    const c = JSON.parse(localStorage.getItem(claveCache(userId)));
    if (!c?.profile) return null;
    // Si la vez anterior se miraron meses antiguos, al abrir se vuelve a la ventana normal.
    const ventana = addDays(todayISO(), -DIAS_INICIALES);
    const desde = c.desde && c.desde > ventana ? c.desde : ventana;
    const recorte = (l) => (l ?? []).filter((x) => x.log_date >= desde);
    return {
      ...vacio, ...c, desde, cerrados: new Set(c.cerrados ?? []),
      meals: recorte(c.meals), exercises: recorte(c.exercises), water: recorte(c.water),
    };
  } catch {
    return null;
  }
}
function guardarCache(userId, raw) {
  try {
    localStorage.setItem(claveCache(userId), JSON.stringify({ ...raw, cerrados: [...raw.cerrados], guardado: Date.now() }));
  } catch {
    /* sin espacio: se sigue sin copia */
  }
}

// Al cerrar sesión se borra la copia, para que nadie más vea los datos en este teléfono.
supabase?.auth.onAuthStateChange((evento) => {
  if (evento !== 'SIGNED_OUT') return;
  try {
    Object.keys(localStorage).filter((k) => k.startsWith('comidia_datos_')).forEach((k) => localStorage.removeItem(k));
  } catch {
    /* sin almacenamiento */
  }
});

/** Primer día con algún registro (para no descargar todo el historial solo para saberlo). */
async function primerRegistro() {
  const r = await Promise.all(['meals', 'exercise_logs'].map((t) =>
    supabase.from(t).select('log_date').order('log_date', { ascending: true }).limit(1)));
  return r.map((x) => x.data?.[0]?.log_date).filter(Boolean).sort()[0] ?? null;
}

/** Reemplaza en `lista` las filas con log_date >= desde (y < hasta) por las nuevas. */
const mezclar = (lista, nuevas, desde, hasta) => [
  ...lista.filter((x) => x.log_date < desde || (hasta && x.log_date >= hasta)),
  ...nuevas,
].sort((a, b) => (a.log_date < b.log_date ? -1 : a.log_date > b.log_date ? 1 : 0));

export function DataProvider({ userId, children }) {
  const [raw, setRaw] = useState(() => leerCache(userId) ?? vacio);
  const [loading, setLoading] = useState(() => !leerCache(userId));
  const [error, setError] = useState(null);
  const [sinConexion, setSinConexion] = useState(false);
  const [fresco, setFresco] = useState(false); // ya llegó la versión de la base (no solo la copia)
  const rawRef = useRef(raw);
  rawRef.current = raw;

  // Actualiza la ventana ya cargada (por defecto los últimos 90 días, o desde lo que se haya pedido antes).
  const reload = useCallback(async () => {
    try {
      const ventana = addDays(todayISO(), -DIAS_INICIALES);
      const desde = rawRef.current.desde && rawRef.current.desde < ventana ? rawRef.current.desde : ventana;
      const rango = { desde };
      const [prof, weights, meals, exercises, water, favorites, cerrados, inicio] = await Promise.all([
        supabase.from('profiles').select('*').eq('user_id', userId).maybeSingle(),
        fetchAll('weight_logs', 'id,log_date,weight_kg,waist_cm,note'),
        fetchAll('meals', COLS.meals, 'log_date', rango),
        fetchAll('exercise_logs', COLS.exercise_logs, 'log_date', rango),
        fetchAll('water_logs', COLS.water_logs, 'log_date', rango),
        fetchAll('favorite_meals', '*', 'name'),
        cargarCerrados(),
        rawRef.current.inicio ? Promise.resolve(rawRef.current.inicio) : primerRegistro(),
      ]);
      if (prof.error) throw prof.error;
      configurarHorarios(prof.data);
      const nuevo = { profile: prof.data, weights, meals, exercises, water, favorites, cerrados, desde, inicio };
      setRaw(nuevo);
      guardarCache(userId, nuevo);
      setError(null);
      setSinConexion(false);
      setFresco(true);
    } catch (e) {
      // Sin conexión y con copia guardada: se sigue mostrando la copia.
      if (rawRef.current.profile) setSinConexion(true);
      else setError(e.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    const c = rawRef.current;
    if (c.profile) configurarHorarios(c.profile);
    reload();
  }, [reload]);

  // Al volver a la app (o recuperar conexión) se actualiza, como máximo una vez por minuto.
  useEffect(() => {
    let ultima = Date.now();
    const alVolver = () => {
      if (document.visibilityState !== 'visible' || Date.now() - ultima < 60_000) return;
      ultima = Date.now();
      reload();
    };
    const alConectar = () => reload();
    document.addEventListener('visibilitychange', alVolver);
    window.addEventListener('online', alConectar);
    return () => {
      document.removeEventListener('visibilitychange', alVolver);
      window.removeEventListener('online', alConectar);
    };
  }, [reload]);

  /** Asegura que estén cargados los días desde `iso` (para ver meses o días antiguos). */
  const pidiendo = useRef(null);
  const asegurarDesde = useCallback(async (iso) => {
    const actual = rawRef.current.desde;
    if (!actual || iso >= actual) return;
    if (rawRef.current.inicio && actual <= rawRef.current.inicio) return; // ya está todo
    const desde = rawRef.current.inicio && iso < rawRef.current.inicio ? rawRef.current.inicio : iso;
    if (pidiendo.current && pidiendo.current <= desde) return;
    pidiendo.current = desde;
    try {
      const rango = { desde, hasta: actual };
      const [meals, exercises, water] = await Promise.all([
        fetchAll('meals', COLS.meals, 'log_date', rango),
        fetchAll('exercise_logs', COLS.exercise_logs, 'log_date', rango),
        fetchAll('water_logs', COLS.water_logs, 'log_date', rango),
      ]);
      setRaw((r) => {
        if (!r.desde || desde >= r.desde) return r;
        return {
          ...r,
          desde,
          meals: mezclar(r.meals, meals, desde, r.desde),
          exercises: mezclar(r.exercises, exercises, desde, r.desde),
          water: mezclar(r.water, water, desde, r.desde),
        };
      });
    } catch (e) {
      console.warn('historial:', e.message ?? e);
    } finally {
      pidiendo.current = null;
    }
  }, []);

  /** Cierra o reabre un día (cambio optimista). */
  const alternarCierre = useCallback(async (fecha, cerrar) => {
    setRaw((r) => {
      const c = new Set(r.cerrados);
      if (cerrar) c.add(fecha);
      else c.delete(fecha);
      return { ...r, cerrados: c };
    });
    await cerrarDia(userId, fecha, cerrar);
  }, [userId]);

  const value = useMemo(() => {
    const ctx = construirContexto(raw);
    // El primer registro real puede ser anterior a los días cargados.
    if (raw.inicio && (!ctx.inicioISO || raw.inicio < ctx.inicioISO)) ctx.inicioISO = raw.inicio;
    const hoy = todayISO();
    const metas = raw.profile && ctx.weights.length ? calcularMetas(raw.profile, ctx, hoy) : null;
    // Los días pasados se evalúan con la meta que tenían, no con la de hoy: así un cambio de meta
    // no recolorea el calendario. Hoy y los días siguientes usan la meta vigente.
    const cambios = historialMetas(raw.profile?.metas_cache);
    const metaDia = (iso) => {
      if (!metas || iso >= hoy || !cambios.length) return metas ? { meta: metas.meta, objetivo: metas.objetivo } : null;
      let c = cambios[0];
      for (const x of cambios) if (x.d <= iso) c = x;
      return { meta: c.meta, objetivo: c.obj ?? metas.objetivo };
    };
    const estadoDe = (iso, kcal) => {
      const m = metaDia(iso);
      return m ? estadoDia(kcal, m.meta, m.objetivo) : 'sin';
    };
    return { ...raw, ctx, metas, metaDia, estadoDe, userId, loading, error, sinConexion, reload, alternarCierre, asegurarDesde };
  }, [raw, userId, loading, error, sinConexion, reload, alternarCierre, asegurarDesde]);

  // Guarda las metas vigentes en el perfil para que los recordatorios usen las mismas cifras que la app,
  // junto con el historial de cambios de meta (una entrada por día en que cambió).
  const { metas, profile } = value;
  const ultimoCache = useRef(null);
  useEffect(() => {
    if (!metas || !profile || !fresco) return;
    const actual = ultimoCache.current ?? profile.metas_cache ?? {};
    const hoy = todayISO();
    const cache = { meta: Math.round(metas.meta), proteina: Math.round(metas.proteina), agua: Math.round(metas.agua), objetivo: metas.objetivo };
    let cambios = historialMetas(actual);
    if (!cambios.length) cambios = [{ d: '2000-01-01', meta: cache.meta, obj: cache.objetivo }];
    const ult = cambios.at(-1);
    if (ult.meta !== cache.meta || ult.obj !== cache.objetivo) {
      const nuevo = { d: hoy, meta: cache.meta, obj: cache.objetivo };
      cambios = ult.d === hoy ? [...cambios.slice(0, -1), nuevo] : [...cambios, nuevo];
    }
    cache.cambios = cambios;
    if (cache.meta === actual.meta && cache.proteina === actual.proteina && cache.agua === actual.agua
      && cache.objetivo === actual.objetivo && JSON.stringify(cambios) === JSON.stringify(actual.cambios ?? null)) return;
    ultimoCache.current = cache;
    supabase.from('profiles').update({ metas_cache: cache }).eq('user_id', userId)
      .then(({ error: e }) => e && console.warn('metas_cache:', e.message));
  }, [metas, profile, userId, fresco]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Cambios de meta guardados en profiles.metas_cache.cambios, ordenados por fecha. Sin historial, la meta guardada vale para todo lo anterior. */
function historialMetas(cache) {
  if (Array.isArray(cache?.cambios) && cache.cambios.length) return [...cache.cambios].sort((a, b) => (a.d < b.d ? -1 : 1));
  if (cache?.meta) return [{ d: '2000-01-01', meta: cache.meta, obj: cache.objetivo }];
  return [];
}
