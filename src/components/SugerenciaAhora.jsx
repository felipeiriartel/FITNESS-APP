import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { TIPOS_COMIDA } from '../lib/calc.js';
import { addDays } from '../lib/dates.js';
import { fmt } from '../lib/format.js';
import { momentoPorHora, sumarUso, usosDe } from '../lib/preferencias.js';
import { vibrar } from '../lib/tacto.js';
import { useData } from '../data.jsx';
import { Miniatura } from './Frecuentes.jsx';
import { Icon, useToast } from './ui.jsx';

const labelDe = (id) => TIPOS_COMIDA.find((t) => t.id === id)?.label ?? id;

/**
 * «Para su almuerzo»: hasta 3 ideas de un toque según la hora, lo que le queda y su historial:
 * lo mismo que comió ayer a esta hora y sus frecuentes que caben en lo que le queda
 * (con más proteína primero si le falta). Solo aparece si esa comida aún no está registrada.
 */
export default function SugerenciaAhora({ fecha, comidasHoy, restante, faltaProteina, abrir }) {
  const { favorites, userId, reload } = useData();
  const toast = useToast();
  const momento = momentoPorHora();
  const [ayer, setAyer] = useState(null);
  const [hechos, setHechos] = useState(new Set());
  const yaRegistrada = comidasHoy.some((m) => m.meal_type === momento);

  useEffect(() => {
    let vigente = true;
    supabase.from('meals').select('meal_type,description,kcal,protein_g,carbs_g,fat_g,items,source')
      .eq('log_date', addDays(fecha, -1)).eq('meal_type', momento)
      .then(({ data }) => vigente && setAyer(data ?? []));
    return () => { vigente = false; };
  }, [fecha, momento]);

  const ideas = useMemo(() => {
    const cabe = (k) => k <= Math.max(restante + 80, 150);
    const lista = [];
    if (ayer?.length) {
      const kcal = ayer.reduce((s, m) => s + m.kcal, 0);
      const prot = ayer.reduce((s, m) => s + Number(m.protein_g), 0);
      if (cabe(kcal)) {
        lista.push({
          id: 'ayer', nombre: ayer.length === 1 ? ayer[0].description : `${labelDe(momento)} de ayer`,
          detalle: ayer.length === 1 ? 'Lo mismo que ayer' : ayer.map((m) => m.description).join(', '),
          kcal, prot, filas: ayer,
        });
      }
    }
    const favs = favorites
      .filter((f) => cabe(f.kcal) && !lista.some((x) => x.nombre === f.name))
      .sort((a, b) => (b.meal_type === momento) - (a.meal_type === momento)
        || (faltaProteina > 25 ? b.protein_g / Math.max(b.kcal, 1) - a.protein_g / Math.max(a.kcal, 1) : 0)
        || usosDe(b) - usosDe(a));
    for (const f of favs.slice(0, 3 - lista.length)) {
      lista.push({ id: f.id, nombre: f.name, detalle: usosDe(f) ? `Frecuente · ${usosDe(f)} ${usosDe(f) === 1 ? 'vez' : 'veces'}` : 'Frecuente', kcal: f.kcal, prot: Number(f.protein_g), fav: f });
    }
    return lista;
  }, [ayer, favorites, momento, restante, faltaProteina]);

  if (yaRegistrada || restante <= 60 || !ideas.length) return null;

  async function agregar(idea) {
    const filas = (idea.filas ?? [{
      description: idea.fav.name, kcal: idea.fav.kcal, protein_g: idea.fav.protein_g, carbs_g: idea.fav.carbs_g,
      fat_g: idea.fav.fat_g, items: idea.fav.items, source: 'favorita',
    }]).map((m) => ({
      user_id: userId, log_date: fecha, meal_type: momento, description: m.description, kcal: m.kcal,
      protein_g: m.protein_g, carbs_g: m.carbs_g, fat_g: m.fat_g, items: m.items, source: m.source ?? 'manual',
    }));
    const { data, error } = await supabase.from('meals').insert(filas).select('id');
    if (error) return toast(error.message, 'error');
    vibrar('ok');
    if (idea.fav) sumarUso(idea.fav, 1);
    setHechos((h) => new Set(h).add(idea.id));
    toast(`${idea.nombre} en ${labelDe(momento).toLowerCase()}: ${fmt(idea.kcal)} kcal`, 'ok', async () => {
      await supabase.from('meals').delete().in('id', data.map((x) => x.id));
      setHechos((h) => { const n = new Set(h); n.delete(idea.id); return n; });
      reload();
    });
    reload();
  }

  return (
    <section className="sugerencia" aria-label={`Sugerencias para su ${labelDe(momento).toLowerCase()}`}>
      <div className="sug-h">
        <Icon name="idea" size={20} />
        <div className="t">
          <b>Para su {labelDe(momento).toLowerCase()}</b>
          <small className="num">Le quedan {fmt(restante)} kcal{faltaProteina > 0 ? ` y ${fmt(faltaProteina)} g de proteína` : ''}</small>
        </div>
      </div>
      <div className="sug-lista">
        {ideas.map((i, n) => (
          <div key={i.id} className="sug-fila" style={{ '--n': n }}>
            <Miniatura nombre={i.nombre} tipo={momento} />
            <span className="t"><b>{i.nombre}</b><small>{i.detalle}</small></span>
            <span className="k"><b className="num">{fmt(i.kcal)}</b><small className="num">{fmt(i.prot)} g prot.</small></span>
            <button className={`mas-redondo${hechos.has(i.id) ? ' hecho' : ''}`} disabled={hechos.has(i.id)} onClick={() => agregar(i)}
              aria-label={`Agregar ${i.nombre} a ${labelDe(momento)}`}>
              <Icon name={hechos.has(i.id) ? 'check' : 'mas'} size={20} stroke={2.4} />
            </button>
          </div>
        ))}
      </div>
      <button className="sug-mas" onClick={() => abrir('sugerir')}>Más ideas con lo que le queda <Icon name="der" size={16} /></button>
    </section>
  );
}
