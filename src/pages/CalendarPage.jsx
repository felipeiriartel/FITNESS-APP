import { useEffect, useRef, useState } from 'react';
import { useSwipe } from '../lib/useSwipe.js';
import { estadosDe, estadoDia } from '../lib/calc.js';
import { MESES, fromISO, toISO, todayISO } from '../lib/dates.js';
import { fmt } from '../lib/format.js';
import { useData } from '../data.jsx';
import { Icon } from '../components/ui.jsx';

const DIAS_SEM = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const CLASE = { ok: 'ok', leve: 'leve', exceso: 'exceso', bajo: 'bajo', sin: '' };

/** Mes, como en el rediseño: la cuadrícula sin marco, el detalle del día elegido y el resumen. */
export default function CalendarPage({ abrirDia }) {
  const { ctx, metas, metaDia, estadoDe, asegurarDesde } = useData();
  const hoy = todayISO();
  const [mes, setMes] = useState(() => {
    const d = fromISO(hoy);
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  // De entrada se ve el último día anterior a hoy con registro (o hoy).
  const [sel, setSel] = useState(() => {
    const previos = [...ctx.intakeByDate.keys()].filter((k) => k < hoy && k.slice(0, 7) === hoy.slice(0, 7)).sort();
    return previos.at(-1) ?? hoy;
  });

  // Los meses anteriores a lo cargado al abrir se piden al llegar a ellos (con la semana previa para la cuadrícula).
  useEffect(() => {
    asegurarDesde(toISO(new Date(mes.y, mes.m, -6, 12)));
  }, [mes, asegurarDesde]);

  const primero = new Date(mes.y, mes.m, 1, 12);
  const offset = (primero.getDay() + 6) % 7;
  const diasMes = new Date(mes.y, mes.m + 1, 0).getDate();
  const celdas = [];
  for (let i = 0; i < offset; i++) celdas.push(null);
  for (let d = 1; d <= diasMes; d++) celdas.push(toISO(new Date(mes.y, mes.m, d, 12)));

  const conteo = { ok: 0, leve: 0, exceso: 0, bajo: 0, sin: 0 };
  let sesiones = 0;
  let kcalTotal = 0;
  let diasReg = 0;
  for (const iso of celdas) {
    if (!iso || iso > hoy) continue;
    const kcal = ctx.intakeByDate.get(iso)?.kcal ?? 0;
    conteo[estadoDe(iso, kcal)]++;
    sesiones += ctx.exerciseByDate.get(iso)?.count ?? 0;
    if (kcal) {
      kcalTotal += kcal;
      diasReg++;
    }
  }

  const dir = useRef('');
  const esMesActual = `${mes.y}-${String(mes.m + 1).padStart(2, '0')}` === hoy.slice(0, 7);
  const irMes = (delta) => {
    if (delta > 0 && esMesActual) return;
    dir.current = delta > 0 ? 'slide-izq' : 'slide-der';
    setMes(({ y, m }) => {
      const d = new Date(y, m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  };
  const swipe = useSwipe({ izquierda: () => irMes(1), derecha: () => irMes(-1) });

  // Detalle del día elegido
  const selD = fromISO(sel);
  const selKcal = ctx.intakeByDate.get(sel)?.kcal ?? 0;
  const dif = Math.round(selKcal - metaDia(sel).meta);
  const selEst = estadoDe(sel, selKcal);
  const ayer = toISO(new Date(fromISO(hoy).getTime() - 86400000));
  const nombreSel = sel === hoy ? `Hoy, ${DIAS_SEM[selD.getDay()].toLowerCase()} ${selD.getDate()}`
    : sel === ayer ? `Ayer, ${DIAS_SEM[selD.getDay()].toLowerCase()} ${selD.getDate()}`
      : `${DIAS_SEM[selD.getDay()]} ${selD.getDate()}`;

  return (
    <div className="stack mes-vista" {...swipe}>
      <div className="cal-h">
        <h1>{MESES[mes.m]}</h1>
        <div className="cal-nav">
          <button className="btn-mini-ic" onClick={() => irMes(-1)} aria-label="Mes anterior"><Icon name="izq" size={18} /></button>
          <span className="y">{mes.y}</span>
          <button className="btn-mini-ic" onClick={() => irMes(1)} aria-label="Mes siguiente" disabled={esMesActual}
            style={{ visibility: esMesActual ? 'hidden' : 'visible' }}><Icon name="der" size={18} /></button>
        </div>
      </div>

      <div key={`${mes.y}-${mes.m}`} className={dir.current}>
        <div className="semana-h">{['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => <span key={i}>{d}</span>)}</div>
        <div className="mes">
          {celdas.map((iso, i) => {
            if (!iso) return <span key={`v${i}`} />;
            const futuro = iso > hoy;
            const kcal = ctx.intakeByDate.get(iso)?.kcal ?? 0;
            const est = futuro ? 'sin' : estadoDe(iso, kcal);
            const ej = ctx.exerciseByDate.get(iso);
            return (
              <button key={iso} className={`dia ${CLASE[est]}${iso === hoy ? ' hoy' : ''}${futuro ? ' futuro' : ''}${iso === sel ? ' sel' : ''}`}
                disabled={futuro} onClick={() => setSel(iso)}
                aria-label={`${iso}: ${estadosDe(metas.objetivo)[est]}${ej ? ', con ejercicio' : ''}`} aria-pressed={iso === sel}>
                {ej && <i className="dot-ej" />}
                {Number(iso.slice(8))}
                {kcal > 0 && <small className="num">{fmt(kcal)}</small>}
              </button>
            );
          })}
        </div>
      </div>

      <div className="ley-mes" aria-label="Significado de los colores">
        {(metas.objetivo === 'bajar'
          ? [['ok', 'En meta'], ['leve', 'Hasta 10% sobre'], ['exceso', 'Exceso'], ['bajo', 'Muy bajo']]
          : [['ok', 'En meta'], ['leve', 'Cerca'], ['exceso', 'Sobre'], ['bajo', 'Bajo']]
        ).map(([e, t]) => <span key={e}><i data-c={e} />{t}</span>)}
        <span><i data-c="ej" />Ejercicio</span>
      </div>

      {sel.slice(0, 7) === `${mes.y}-${String(mes.m + 1).padStart(2, '0')}` && (
        <section className="detalle-dia">
          <h2>{nombreSel}</h2>
          <div className="kv"><span>Consumido</span><b className="num">{fmt(selKcal)} kcal</b></div>
          {selKcal > 0 && (
            <div className="kv">
              <span>{dif > 0 ? 'Sobre la meta' : 'Bajo la meta'}</span>
              <b className={`num dif-${selEst}`}>{dif > 0 ? '+' : '−'}{fmt(Math.abs(dif))}</b>
            </div>
          )}
          <button className="btn block ver-dia" onClick={() => abrirDia(sel)}>Ver ese día</button>
        </section>
      )}

      <section className="detalle-dia resumen-mes">
        <h2>Resumen del mes</h2>
        <div className="kv"><span>Días en meta</span><b className="num">{conteo.ok}</b></div>
        <div className="kv"><span>{metas.objetivo === 'bajar' ? 'Días sobre la meta' : 'Días cerca de la meta'}</span><b className="num">{metas.objetivo === 'bajar' ? conteo.leve + conteo.exceso : conteo.leve}</b></div>
        <div className="kv"><span>{metas.objetivo === 'bajar' ? 'Sin registro o incompletos' : 'Días lejos de la meta'}</span><b className="num">{metas.objetivo === 'bajar' ? conteo.sin + conteo.bajo : conteo.bajo + conteo.exceso}</b></div>
        <div className="kv"><span>Promedio por día</span><b className="num">{diasReg ? `${fmt(kcalTotal / diasReg)} kcal` : '—'}</b></div>
        <div className="kv"><span>Sesiones de ejercicio</span><b className="num">{sesiones}</b></div>
      </section>
      <small className="muted">{metas.objetivo === 'bajar'
        ? 'Un día «muy bajo» (menos del 60% de la meta) suele indicar que faltó registrar algo.'
        : 'Para subir de peso importa llegar a la meta: un día bajo el 80% cuenta como bajo la meta.'}</small>
    </div>
  );
}
