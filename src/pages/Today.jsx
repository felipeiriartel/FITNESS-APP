import { useCallback, useEffect, useRef, useState } from 'react';
import SugerenciaAhora from '../components/SugerenciaAhora.jsx';
import { vibrar } from '../lib/tacto.js';
import { supabase } from '../lib/supabase.js';
import { EJERCICIOS, estadosDe, FACTOR_EJERCICIO, TIPOS_COMIDA, estadoDia, gastoDelDia, racha } from '../lib/calc.js';
import { DIAS_CORTOS, addDays, formatLargo, fromISO, startOfWeek, todayISO } from '../lib/dates.js';
import { fmt } from '../lib/format.js';
import { useData } from '../data.jsx';
import { Contador, Icon, Pill, quieto, useToast } from '../components/ui.jsx';
import { useSwipe } from '../lib/useSwipe.js';
import WaterInput from '../components/WaterInput.jsx';
import { useFotos } from '../lib/useFotos.js';
import WeeklyCard from '../components/WeeklyCard.jsx';
import NotifButton from '../components/NotifButton.jsx';
import ComidasRecibidas from '../components/ComidasRecibidas.jsx';
import { AmigosAviso } from '../components/Amigos.jsx';
import { AvisoPrueba } from '../components/Suscripcion.jsx';
import { Miniatura } from '../components/Frecuentes.jsx';

const iniciales = (n) => (n ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
const PRINCIPALES = ['desayuno', 'almuerzo', 'once', 'cena'];
const CLASE_ESTADO = { ok: 'ok', leve: 'leve', exceso: 'exceso', bajo: 'exceso' };

/** Vuelve a disparar una animación CSS (clase «pop») cuando cambia la clave. */
function usePop(clave, grupo) {
  const ref = useRef(null);
  const previa = useRef({ clave, grupo });
  useEffect(() => {
    const p = previa.current;
    previa.current = { clave, grupo };
    if (p.clave === clave || p.grupo !== grupo) return; // otro día: no es un cambio
    const el = ref.current;
    if (!el || quieto()) return;
    el.classList.remove('pop');
    void el.offsetWidth; // reinicia la animación
    el.classList.add('pop');
  }, [clave, grupo]);
  return ref;
}

export default function Today({ fecha, setFecha, abrir, irAProgreso, irAAjustes }) {
  const { metas, metaDia, estadoDe, ctx, exercises, water, weights, reload, profile, cerrados, alternarCierre, asegurarDesde, desde } = useData();
  const toast = useToast();
  const [meals, setMeals] = useState([]);
  const hoy = todayISO();

  const cargar = useCallback(async () => {
    const { data } = await supabase.from('meals').select('*').eq('log_date', fecha).order('created_at');
    setMeals(data ?? []);
  }, [fecha]);
  // Solo los registros antiguos pueden tener foto; las nuevas no se guardan.
  const fotos = useFotos(meals.map((m) => m.photo_path));

  useEffect(() => {
    cargar();
  }, [cargar, ctx]);
  // Días más antiguos que los cargados al abrir: se piden al ir a verlos (con una semana de margen).
  useEffect(() => {
    asegurarDesde(addDays(fecha, -7));
  }, [fecha, asegurarDesde]);

  // La última comida agregada «golpea» su cifra.
  const ids = useRef({ fecha, set: null });
  const [nueva, setNueva] = useState(null);
  useEffect(() => {
    const prev = ids.current;
    if (prev.fecha === fecha && prev.set) {
      const agregada = meals.find((m) => !prev.set.has(m.id));
      if (agregada) setNueva(agregada.id);
    } else setNueva(null);
    ids.current = { fecha, set: new Set(meals.map((m) => m.id)) };
  }, [meals, fecha]);

  const consumo = ctx.intakeByDate.get(fecha) ?? { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
  const ejerciciosDia = exercises.filter((e) => e.log_date === fecha);
  const kcalEj = ejerciciosDia.reduce((s, e) => s + e.kcal_est, 0);
  const aguaDia = ctx.waterByDate.get(fecha) ?? 0;
  const metaHoy = metaDia(fecha).meta;
  const estado = estadoDe(fecha, consumo.kcal);
  const restante = Math.round(metaHoy - consumo.kcal);
  const gasto = gastoDelDia(metas, kcalEj);
  const extraEjercicio = Math.round(kcalEj * FACTOR_EJERCICIO);
  const previsto = Math.round(gasto - metas.meta); // déficit si come justo la meta
  const balance = consumo.kcal - gasto;
  const pesoDia = weights.find((w) => w.log_date === fecha);
  const pesoInicial = weights[0];
  const r = racha(ctx.intakeByDate, hoy);
  // Una racha que llega al borde de lo cargado sigue más atrás: se piden 90 días más.
  const rachaAlBorde = desde && r.actual > 0 && addDays(hoy, -r.actual) <= desde;
  useEffect(() => {
    if (rachaAlBorde) asegurarDesde(addDays(desde, -90));
  }, [rachaAlBorde, desde, asegurarDesde]);
  const esLunes = new Date().getDay() === 1;
  const cerrado = cerrados.has(fecha);
  const pctKcal = metaHoy > 0 ? Math.min(100, (consumo.kcal / metaHoy) * 100) : 0;
  const cifraRef = usePop(consumo.kcal, fecha);

  // Deslizar a la derecha: día anterior. A la izquierda: día siguiente (hasta hoy).
  const dir = useRef('');
  const irDia = (delta) => {
    const nuevoDia = addDays(fecha, delta);
    if (nuevoDia > hoy) return;
    dir.current = delta > 0 ? 'slide-izq' : 'slide-der';
    setFecha(nuevoDia);
  };
  const swipe = useSwipe({ izquierda: () => irDia(1), derecha: () => irDia(-1) });

  async function deshacerAgua() {
    const ultimo = water.filter((w) => w.log_date === fecha).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (!ultimo) return;
    await supabase.from('water_logs').delete().eq('id', ultimo.id);
    toast(`Se quitaron ${fmt(ultimo.ml)} ml de agua`);
    reload();
  }

  async function cerrar(si) {
    if (si) vibrar('ok');
    await alternarCierre(fecha, si);
    if (!si) return;
    const est = estadoDe(fecha, consumo.kcal);
    toast(est === 'ok' ? 'Día cerrado en meta' : est === 'leve' ? 'Día cerrado levemente sobre la meta' : 'Día cerrado', 'ok',
      () => alternarCierre(fecha, false));
  }

  const nombre = profile?.display_name?.trim().split(/\s+/)[0];
  const titulo = fecha === hoy ? (nombre ? `Hola, ${nombre}` : 'Hoy') : fecha === addDays(hoy, -1) ? 'Ayer' : formatLargo(fecha).split(' ')[0];
  const subtitulo = fecha === hoy ? `Hoy, ${formatLargo(fecha).toLowerCase()}` : formatLargo(fecha);
  const textoEstado = cerrado
    ? `Día cerrado · ${estadosDe(metas.objetivo)[estado].toLowerCase()}`
    : estadosDe(metas.objetivo)[estado];

  const tipos = TIPOS_COMIDA.filter((t) => PRINCIPALES.includes(t.id) || meals.some((m) => m.meal_type === t.id));
  const ejPrincipal = ejerciciosDia[0];
  const pesoMostrado = pesoDia ?? null;
  const difPeso = pesoMostrado && pesoInicial && pesoInicial.log_date !== pesoMostrado.log_date
    ? pesoMostrado.weight_kg - pesoInicial.weight_kg : null;

  return (
    <div className="stack hoy" {...swipe}>
      <header className="saludo">
        <button className="btn-ic avatar" onClick={irAAjustes} aria-label="Mi perfil, horarios y ajustes">
          {iniciales(profile?.display_name) || <Icon name="usuario" size={20} />}
        </button>
        <div className="t">
          <b>{titulo}</b>
          <small>{subtitulo}{fecha !== hoy && <> · <button className="link-hoy" onClick={() => setFecha(hoy)}>Volver a hoy</button></>}</small>
        </div>
        <NotifButton irAAjustes={irAAjustes} />
        <button className="btn-ic" onClick={() => abrir('favoritas')} aria-label="Buscar en frecuentes y alimentos"><Icon name="buscar" size={21} /></button>
      </header>

      <SemanaTira fecha={fecha} hoy={hoy} setFecha={(d) => { dir.current = d > fecha ? 'slide-izq' : 'slide-der'; setFecha(d); }} />

      <div key={fecha} className={`stack ${dir.current}`}>
        <section className="resumen" aria-label="Resumen de calorías">
          <div className="res-top">
            <Pill estado={estado}>{textoEstado}</Pill>
            {fecha === hoy && r.actual > 0 && (
              <span className={`racha${r.hoyRegistrado ? '' : ' pendiente'}`}
                title={r.hoyRegistrado ? `Récord: ${r.mejor} días` : 'Registre algo hoy para mantener la racha'}>
                <Icon name="racha" size={17} />
                <span className="num">{r.actual} {r.actual === 1 ? 'día seguido' : 'días seguidos'}</span>
              </span>
            )}
          </div>
          <div className="mancha" aria-hidden="true"><small>comido</small><b className="num">{fmt(consumo.kcal)}</b></div>
          <p className="grande">
            <b ref={cifraRef} className="num"><Contador valor={Math.abs(restante)} /></b>
            <span>{restante < 0 ? 'kcal sobre la meta' : 'kcal le quedan'}</span>
          </p>
          <div className={`barra${restante < 0 ? ' over' : ''}`} role="progressbar" aria-valuenow={Math.round(pctKcal)} aria-valuemin={0} aria-valuemax={100} aria-label="Calorías del día">
            <i style={{ transform: `scaleX(${pctKcal / 100})` }} />
          </div>
          <div className="leyenda">
            <span>Meta del día <b className="num">{fmt(metaHoy)}</b></span>
            <span className="comido">Comido <b className="num">{fmt(consumo.kcal)}</b></span>
          </div>
          <div className="leyenda extra">
            {extraEjercicio > 0 && <span>Incluye <b className="num">+{fmt(extraEjercicio)}</b> por el ejercicio</span>}
            {!extraEjercicio && (fecha === hoy || !consumo.kcal) && (
              <span>{metas.objetivo === 'mantener' && Math.abs(previsto) < 50
                ? 'Si llega a la meta, comerá lo mismo que gasta.'
                : <>Si llega a la meta, su {previsto >= 0 ? 'déficit' : 'superávit'} será de <b className="num">{fmt(Math.abs(previsto))} kcal</b></>}</span>
            )}
            {!extraEjercicio && fecha !== hoy && consumo.kcal > 0 && (
              <span>{balance < 0 ? 'Déficit' : 'Superávit'} del día: <b className="num">{fmt(Math.abs(balance))} kcal</b></span>
            )}
          </div>
          <div className="macros">
            <MacroR clase="p" nombre="Proteína" valor={consumo.protein_g} meta={metas.proteina} />
            <MacroR clase="c" nombre="Carbos" valor={consumo.carbs_g} meta={metas.carbos} />
            <MacroR clase="g" nombre="Grasas" valor={consumo.fat_g} meta={metas.grasa} />
          </div>
        </section>

        {fecha === hoy && (
          <SugerenciaAhora fecha={fecha} comidasHoy={meals} restante={restante}
            faltaProteina={Math.round(metas.proteina - consumo.protein_g)} abrir={abrir} />
        )}
        {fecha === hoy && <AvisoPrueba irAAjustes={irAAjustes} />}
        {fecha === hoy && <AmigosAviso abrir={abrir} />}
        <ComidasRecibidas abrir={abrir} />
        {fecha === hoy && esLunes && <WeeklyCard semana="pasada" compacto onVerMas={irAProgreso} />}

        <section className="sec carta-box" aria-label="Comidas del día">
          <div className="sec-h">
            <h2>{fecha === hoy ? 'La carta de hoy' : 'La carta del día'}</h2>
            <b className="num">{fmt(consumo.kcal)} kcal</b>
          </div>
          {tipos.map((t) => {
            const grupo = meals.filter((m) => m.meal_type === t.id);
            if (!grupo.length) {
              return (
                <div key={t.id} className="momento">
                  <button className="hueco" onClick={() => abrir('menu', { tipo: t.id })}>
                    <Icon name="mas" size={20} /> Agregar {t.label.toLowerCase()}
                  </button>
                </div>
              );
            }
            return (
              <div key={t.id} className="momento">
                <div className="mom-h"><span>{t.label}</span><span className="num">{fmt(grupo.reduce((s, m) => s + m.kcal, 0))} kcal</span></div>
                {grupo.map((m) => (
                  <button key={m.id} className="plato" onClick={() => abrir('comida', { editar: m })} aria-label={`Editar ${m.description}`}>
                    <Miniatura foto={m.photo_path && fotos[m.photo_path]} nombre={m.description} tipo={m.meal_type} />
                    <span className="t">
                      <b>{m.description}</b>
                      <small className="num">P {fmt(m.protein_g)} · C {fmt(m.carbs_g)} · G {fmt(m.fat_g)} g</small>
                    </span>
                    <span className={`k${nueva === m.id && !quieto() ? ' pop' : ''}`}>
                      <b className="num">{fmt(m.kcal)}</b><small className="num">{fmt(m.protein_g)} g prot.</small>
                    </span>
                  </button>
                ))}
              </div>
            );
          })}
          <button className="copiar" onClick={() => abrir('copiar')}><Icon name="copiar" size={18} /> Copiar de otro día</button>
        </section>

        <section className="fila agua" aria-label="Agua">
          <div className="fila-h">
            <Icon name="agua" className="ic" />
            <div className="t"><b>Agua</b></div>
            <div className="v num">{fmt(aguaDia / 1000, 2)}<em> / {fmt(metas.agua / 1000, 1)} L</em></div>
          </div>
          <div className="barra" aria-hidden="true"><i style={{ transform: `scaleX(${Math.min(1, aguaDia / (metas.agua || 1))})` }} /></div>
          <WaterInput fecha={fecha}>
            {aguaDia > 0 && (
              <button className="chip sutil" onClick={deshacerAgua} aria-label="Deshacer el último registro de agua"><Icon name="deshacer" size={18} /></button>
            )}
          </WaterInput>
          <small className="nota">Solo agua. Jugos, bebidas o café con leche van como comida, en «Bebida».</small>
        </section>

        <div className="duo">
          <button className="fila ej" onClick={() => abrir('ejercicio', ejPrincipal ? { existente: ejPrincipal } : undefined)}
            aria-label={ejPrincipal ? 'Editar ejercicio' : 'Registrar ejercicio'}>
            <Icon name={ejPrincipal ? EJERCICIOS[ejPrincipal.exercise_type]?.icono ?? 'ejercicio' : 'ejercicio'} className="ic" size={26} />
            <span className="t">
              <b>{ejPrincipal ? EJERCICIOS[ejPrincipal.exercise_type]?.label ?? ejPrincipal.exercise_type : 'Ejercicio'}</b>
              <small>{ejPrincipal
                ? `${ejPrincipal.duration_min} min${ejerciciosDia.length > 1 ? ` · ${ejerciciosDia.length} sesiones` : ''}`
                : 'Sin ejercicio'}</small>
            </span>
            <span className="v num">{ejPrincipal ? <>{fmt(kcalEj)}<em> kcal</em></> : <em>Agregar</em>}</span>
          </button>
          <button className="fila peso" onClick={() => abrir('peso')} aria-label={pesoMostrado ? 'Editar peso' : 'Registrar peso'}>
            <Icon name="peso" className="ic" size={26} />
            <span className="t">
              <b>{fecha === hoy ? 'Peso de hoy' : 'Peso'}</b>
              <small>{difPeso != null ? `${difPeso <= 0 ? '−' : '+'}${fmt(Math.abs(difPeso), 1)} kg desde el inicio` : 'En ayunas, antes de comer'}</small>
            </span>
            <span className="v num">{pesoMostrado ? <>{fmt(pesoMostrado.weight_kg, 1)}<em> kg</em></> : <em>Registrar</em>}</span>
          </button>
        </div>
        {ejerciciosDia.length > 1 && (
          <div className="ej-extra">
            {ejerciciosDia.slice(1).map((e) => (
              <button key={e.id} className="chip" onClick={() => abrir('ejercicio', { existente: e })}>
                {EJERCICIOS[e.exercise_type]?.label ?? e.exercise_type} · {e.duration_min} min · {fmt(e.kcal_est)} kcal
              </button>
            ))}
            <button className="chip sutil" onClick={() => abrir('ejercicio')}><Icon name="mas" size={16} /> Otro</button>
          </div>
        )}

        <section className={`cierre${cerrado ? ' hecho' : ''}`}>
          {cerrado ? (
            <>
              <div className="t"><b>Día cerrado</b><small className="num">{fmt(consumo.kcal)} de {fmt(metaHoy)} kcal. Así queda en su calendario.</small></div>
              <button className="chip" onClick={() => cerrar(false)}>Reabrir</button>
            </>
          ) : (
            <>
              <div className="t"><b>{fecha === hoy ? '¿Terminó por hoy?' : '¿Ya registró todo ese día?'}</b><small>Ciérrelo para que quede completo en su calendario.</small></div>
              <button className="btn primary mini-btn" onClick={() => cerrar(true)} disabled={!consumo.kcal}>Cerrar el día</button>
            </>
          )}
        </section>

        <button className="link-fila" onClick={() => abrir('sugerir')}>
          <Icon name="idea" /><span>¿Qué puedo comer con lo que me queda?</span><Icon name="der" className="chev" />
        </button>
      </div>
    </div>
  );
}

function MacroR({ clase, nombre, valor, meta }) {
  const pct = meta > 0 ? Math.min(1, valor / meta) : 0;
  return (
    <div className={`macro ${clase}${valor > meta ? ' over' : ''}`}>
      <small>{nombre}</small>
      <div className="num">{fmt(valor)}<em> / {fmt(meta)} g</em></div>
      <div className="barra" aria-hidden="true"><i style={{ transform: `scaleX(${pct})` }} /></div>
    </div>
  );
}

/** Los 7 días de la semana (lunes a domingo); el punto muestra cómo quedó cada día. */
function SemanaTira({ fecha, hoy, setFecha }) {
  const { ctx, estadoDe, cerrados } = useData();
  const lunes = startOfWeek(fecha);
  return (
    <div className="semana-tira" role="group" aria-label="Días de la semana">
      {DIAS_CORTOS.map((d, i) => {
        const iso = addDays(lunes, i);
        const kcal = ctx.intakeByDate.get(iso)?.kcal ?? 0;
        const futuro = iso > hoy;
        // Hoy se marca solo cuando está cerrado; los días pasados, si tienen registro.
        const est = !futuro && kcal && (iso !== hoy || cerrados.has(iso)) ? CLASE_ESTADO[estadoDe(iso, kcal)] ?? '' : '';
        return (
          <button key={iso} className={`dia-t${iso === fecha ? ' on' : ''}`} disabled={futuro} aria-pressed={iso === fecha}
            aria-label={formatLargo(iso)} onClick={() => setFecha(iso)}>
            <i className={`pt ${est}`} /><span>{d}</span><b className="num">{fromISO(iso).getDate()}</b>
          </button>
        );
      })}
    </div>
  );
}
