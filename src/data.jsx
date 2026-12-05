import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { fetchAll, supabase } from './lib/supabase.js';
import { calcularMetas, construirContexto } from './lib/calc.js';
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
    return { ...raw, ctx, metas, userId, loading, error, reload, alternarCierre };
  }, [raw, userId, loading, error, reload, alternarCierre]);

  // Guarda las metas vigentes en el perfil para que los recordatorios usen las mismas cifras que la app.
  const { metas, profile } = value;
  const ultimoCache = useRef(null);
  useEffect(() => {
    if (!metas || !profile) return;
    const cache = { meta: Math.round(metas.meta), proteina: Math.round(metas.proteina), agua: Math.round(metas.agua), objetivo: metas.objetivo };
    const actual = ultimoCache.current ?? profile.metas_cache ?? {};
    if (cache.meta === actual.meta && cache.proteina === actual.proteina && cache.agua === actual.agua && cache.objetivo === actual.objetivo) return;
    ultimoCache.current = cache;
    supabase.from('profiles').update({ metas_cache: cache }).eq('user_id', userId)
      .then(({ error: e }) => e && console.warn('metas_cache:', e.message));
  }, [metas, profile, userId]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
