import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { fetchAll, supabase } from './lib/supabase.js';
import { calcularMetas, construirContexto, estadoDia } from './lib/calc.js';
import { todayISO } from './lib/dates.js';
import { cargarCerrados, cerrarDia, configurarHorarios } from './lib/preferencias.js';

const Ctx = createContext(null);
export const useData = () => useContext(Ctx);

const vacio = { profile: null, weights: [], meals: [], exercises: [], water: [], favorites: [], cerrados: new Set() };

export function DataProvider({ userId, children }) {
  const [raw, setRaw] = useState(vacio);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const reload = useCallback(async () => {
    try {
      const [prof, weights, meals, exercises, water, favorites, cerrados] = await Promise.all([
        supabase.from('profiles').select('*').eq('user_id', userId).maybeSingle(),
        fetchAll('weight_logs', 'id,log_date,weight_kg,waist_cm,note'),
        fetchAll('meals', 'id,log_date,kcal,protein_g,carbs_g,fat_g'),
        fetchAll('exercise_logs', 'id,log_date,exercise_type,duration_min,intensity,kcal_est,description'),
        fetchAll('water_logs', 'id,log_date,ml,created_at'),
        fetchAll('favorite_meals', '*', 'name'),
        cargarCerrados(),
      ]);
      if (prof.error) throw prof.error;
      configurarHorarios(prof.data);
      setRaw({ profile: prof.data, weights, meals, exercises, water, favorites, cerrados });
      setError(null);
    } catch (e) {
      setError(e.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    reload();
  }, [reload]);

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
    return { ...raw, ctx, metas, metaDia, estadoDe, userId, loading, error, reload, alternarCierre };
  }, [raw, userId, loading, error, reload, alternarCierre]);

  // Guarda las metas vigentes en el perfil para que los recordatorios usen las mismas cifras que la app,
  // junto con el historial de cambios de meta (una entrada por día en que cambió).
  const { metas, profile } = value;
  const ultimoCache = useRef(null);
  useEffect(() => {
    if (!metas || !profile) return;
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
  }, [metas, profile, userId]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Cambios de meta guardados en profiles.metas_cache.cambios, ordenados por fecha. Sin historial, la meta guardada vale para todo lo anterior. */
function historialMetas(cache) {
  if (Array.isArray(cache?.cambios) && cache.cambios.length) return [...cache.cambios].sort((a, b) => (a.d < b.d ? -1 : 1));
  if (cache?.meta) return [{ d: '2000-01-01', meta: cache.meta, obj: cache.objetivo }];
  return [];
}
