import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { TIPOS_COMIDA } from '../lib/calc.js';
import { addDays, formatLargo, todayISO } from '../lib/dates.js';
import { fmt } from '../lib/format.js';
import { useData } from '../data.jsx';
import { ErrorBox, Icon, Modal, Spinner, useToast } from './ui.jsx';

/** Copia comidas de otro día al día que se está viendo. */
export default function CopyDay({ fecha, onClose }) {
  const { userId, reload, ctx } = useData();
  const toast = useToast();
  // Por defecto, el último día anterior con comidas.
  const [origen, setOrigen] = useState(() => {
    const dias = [...ctx.intakeByDate.keys()].filter((d) => d < fecha && ctx.intakeByDate.get(d)?.kcal > 0).sort();
    return dias[dias.length - 1] ?? addDays(fecha, -1);
  });
  const [comidas, setComidas] = useState(null);
  const [elegidas, setElegidas] = useState(new Set());
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let vigente = true;
    setComidas(null);
    supabase.from('meals').select('*').eq('log_date', origen).order('created_at').then(({ data, error: e }) => {
      if (!vigente) return;
      if (e) return setError(e.message);
      setComidas(data ?? []);
      setElegidas(new Set()); // nada marcado: se elige solo lo que se repitió
    });
    return () => {
      vigente = false;
    };
  }, [origen]);

  const alternar = (id) => setElegidas((prev) => {
    const n = new Set(prev);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });

  const seleccion = (comidas ?? []).filter((c) => elegidas.has(c.id));
  const marcarTipo = (tipo) => setElegidas((prev) => {
    const delTipo = (comidas ?? []).filter((c) => c.meal_type === tipo);
    const todos = delTipo.every((c) => prev.has(c.id));
    const n = new Set(prev);
    delTipo.forEach((c) => (todos ? n.delete(c.id) : n.add(c.id)));
    return n;
  });
  const total = seleccion.reduce((s, c) => s + c.kcal, 0);

  async function copiar() {
    if (!seleccion.length) return;
    setOcupado(true);
    setError(null);
    const filas = seleccion.map((c) => ({
      user_id: userId, log_date: fecha, meal_type: c.meal_type, description: c.description,
      kcal: c.kcal, protein_g: c.protein_g, carbs_g: c.carbs_g, fat_g: c.fat_g,
      items: c.items, ai_confidence: c.ai_confidence, source: c.source,
    }));
    const { data: nuevas, error: e } = await supabase.from('meals').insert(filas).select('id');
    setOcupado(false);
    if (e) return setError(e.message);
    toast(`${filas.length} ${filas.length === 1 ? 'comida copiada' : 'comidas copiadas'} (${fmt(total)} kcal)`, 'ok', async () => {
      await supabase.from('meals').delete().in('id', nuevas.map((x) => x.id));
      reload();
    });
    await reload();
    onClose();
  }

  const atajos = [
    { label: 'Ayer', d: addDays(fecha, -1) },
    { label: 'Anteayer', d: addDays(fecha, -2) },
    { label: 'Hace una semana', d: addDays(fecha, -7) },
  ];

  return (
    <Modal title="Copiar comidas de otro día" onClose={onClose} footer={
      <button className="btn primary big block" disabled={ocupado || !seleccion.length} onClick={copiar}>
        {ocupado ? <><Spinner /> Copiando…</> : seleccion.length
          ? `Copiar ${seleccion.length} ${seleccion.length === 1 ? 'comida' : 'comidas'} · ${fmt(total)} kcal`
          : 'Marque al menos una comida'}
      </button>
    }>
      <div className="stack">
        <div className="chips scroll">
          {atajos.map((a) => (
            <button key={a.d} className={`chip${origen === a.d ? ' on' : ''}`} onClick={() => setOrigen(a.d)}>{a.label}</button>
          ))}
        </div>
        <label className="field">
          Otro día
          <input type="date" value={origen} max={todayISO()} onChange={(e) => e.target.value && setOrigen(e.target.value)} />
        </label>
        <small className="muted">Comidas del {formatLargo(origen).toLowerCase()}. Marque solo lo que repitió; se copia a la misma comida del día.</small>

        {comidas === null && <div className="empty"><Spinner /></div>}
        {comidas?.length === 0 && <div className="empty"><Icon name="almuerzo" size={36} stroke={1.6} />No hay comidas registradas ese día. Pruebe con otra fecha.</div>}
        {comidas?.length > 0 && TIPOS_COMIDA.filter((t) => comidas.some((c) => c.meal_type === t.id)).map((t) => {
          const delTipo = comidas.filter((c) => c.meal_type === t.id);
          const todos = delTipo.every((c) => elegidas.has(c.id));
          return (
            <div key={t.id} className="cop-bloque">
              <div className="cop-grupo">
                <span>{t.label}</span>
                <button className="link-mini" onClick={() => marcarTipo(t.id)}>{todos ? 'Quitar todo' : `Marcar ${t.label.toLowerCase()}`}</button>
              </div>
              <div className="list">
                {delTipo.map((c) => (
                  <label className="list-item check" key={c.id} style={{ cursor: 'pointer' }}>
                    <input type="checkbox" checked={elegidas.has(c.id)} onChange={() => alternar(c.id)} />
                    <span className="grow item-title" style={{ fontWeight: 600 }}>{c.description}</span>
                    <span className="item-kcal num">{fmt(c.kcal)}</span>
                  </label>
                ))}
              </div>
            </div>
          );
        })}
        <ErrorBox>{error}</ErrorBox>
      </div>
    </Modal>
  );
}
