import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { MESES, todayISO } from '../lib/dates.js';
import { useData } from '../data.jsx';
import { Icon, Spinner } from '../components/ui.jsx';
import { useSocial } from '../social.jsx';

const CADA_MS = 20000; // se actualiza cada 20 segundos mientras está abierta

const iniciales = (n) => n.trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
const COLORES = ['#c792f2', '#ff9f45', '#43c9dc', '#8fb1ff', '#ff7aa8', '#b8e05a', '#e0b07a'];
const colorDe = (n) => COLORES[[...n].reduce((s, c) => s + c.charCodeAt(0), 0) % COLORES.length];

function mesAnterior(iso) {
  const [y, m] = iso.split('-').map(Number);
  const d = new Date(y, m - 2, 1, 12);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

const corto = (f) => (f.es_yo ? 'usted' : f.nombre.split(' ')[0]);
function tituloLider(filas, conPuntos) {
  if (!filas?.length || !conPuntos) return 'Sin líder aún';
  if (filas.filter((f) => f.posicion === 1).length > 1) return 'Empate';
  const n = corto(filas[0]);
  return n.charAt(0).toUpperCase() + n.slice(1);
}
function textoLider(filas, conPuntos) {
  if (!filas?.length || !conPuntos) return 'Todavía nadie suma puntos este mes';
  const primeros = filas.filter((f) => f.posicion === 1);
  if (primeros.length > 1) {
    const nombres = primeros.map(corto);
    return `Empate en el 1.º lugar: ${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]} con ${primeros[0].puntos} pts`;
  }
  return `Va ganando ${corto(filas[0])} con ${filas[0].puntos} pts`;
}

export default function Ranking({ abrir }) {
  const { ctx } = useData();
  const { soloAmigos, solicitudes } = useSocial();
  const hoy = todayISO();
  const [filas, setFilas] = useState(null); // null = cargando
  const [anterior, setAnterior] = useState(null);
  const [error, setError] = useState(null);
  const [, setActualizado] = useState(null);

  const cargar = useCallback(async () => {
    const { data, error: e } = await supabase.rpc('ranking_mes');
    if (e) {
      setError(/ranking_mes|function|schema cache/i.test(e.message)
        ? 'El ranking se está activando. Vuelva a abrir esta pestaña en unos minutos.'
        : 'No se pudo cargar el ranking. Revise su conexión.');
      setFilas((f) => f ?? []);
      return;
    }
    setError(null);
    setFilas(data ?? []);
    setActualizado(new Date());
  }, []);

  useEffect(() => {
    cargar();
    supabase.rpc('ranking_mes', { p_mes: mesAnterior(hoy) }).then(({ data }) => setAnterior(data?.[0] ?? null));
    const id = setInterval(() => document.visibilityState === 'visible' && cargar(), CADA_MS);
    const alVolver = () => document.visibilityState === 'visible' && cargar();
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [cargar, hoy, ctx, soloAmigos.length]); // ctx cambia al registrar algo; también al sumar amigos

  const [y, m, d] = hoy.split('-').map(Number);
  const diasMes = new Date(y, m, 0).getDate();
  const quedan = diasMes - d;
  const yo = filas?.find((f) => f.es_yo);
  const lider = filas?.[0];
  const conPuntos = filas?.some((f) => f.puntos > 0);

  let mensaje = null;
  if (yo && lider) {
    if (yo.posicion === 1 && conPuntos) {
      const segundo = filas.find((f) => !f.es_yo);
      const ventaja = segundo ? yo.puntos - segundo.puntos : 0;
      mensaje = ventaja > 0 ? `Va primero con ${ventaja} ${ventaja === 1 ? 'punto' : 'puntos'} de ventaja. ¡Defiéndalo!` : 'Va primero, pero empatado. Un día verde lo deja solo arriba.';
    } else if (conPuntos) {
      const faltan = lider.puntos - yo.puntos;
      const diasVerdes = Math.ceil((faltan + 1) / 2);
      mensaje = `Le faltan ${faltan} ${faltan === 1 ? 'punto' : 'puntos'} para el 1.º lugar: unos ${diasVerdes} ${diasVerdes === 1 ? 'día verde' : 'días verdes'}.`;
    } else {
      mensaje = 'Nadie suma puntos todavía. Un día verde hoy lo deja primero.';
    }
  }

  const segundo = filas?.find((f) => !f.es_yo);
  let titular = 'Nadie suma puntos todavía';
  let bajada = <>Cada día dentro de su meta suma 2 puntos. Registre lo que come hoy y parte primero.</>;
  if (conPuntos && yo) {
    const pts = <b>{yo.puntos} {yo.puntos === 1 ? 'punto' : 'puntos'}</b>;
    if (yo.posicion === 1) {
      const ventaja = segundo ? yo.puntos - segundo.puntos : 0;
      titular = ventaja > 0 || !segundo ? '¡Va primero!' : '¡Va primero, empatado!';
      bajada = segundo
        ? <>{pts}, {ventaja > 0 ? `${ventaja} más que ${segundo.nombre.split(' ')[0]}` : `igual que ${segundo.nombre.split(' ')[0]}`}. Un día en meta suma 2.</>
        : <>{pts}. Un día en meta suma 2.</>;
    } else {
      titular = `Va ${yo.posicion}.º`;
      bajada = <>{pts}. {mensaje}</>;
    }
  } else if (conPuntos && lider) {
    titular = tituloLider(filas, conPuntos);
    bajada = <>{textoLider(filas, conPuntos)}</>;
  }

  return (
    <div className="stack ranking-vista">
      <div className="top">
        <div>
          <h1>Ranking</h1>
          <div className="sub">{MESES[m - 1]} · {quedan === 0 ? 'último día' : `quedan ${quedan} ${quedan === 1 ? 'día' : 'días'}`}</div>
        </div>
      </div>

      {filas !== null && !soloAmigos.length && !error && (
        <div className="alert info">El ranking es solo entre amigos. Agréguelos abajo o mándeles su enlace de invitación.</div>
      )}

      <section className="lider-fiel" aria-label="Líder del mes">
        <Icon name="corona" size={34} className="corona" />
        <h2>{titular}</h2>
        <p>{bajada}</p>
      </section>

      {error && <div className="alert warn">{error}</div>}

      {!(error && !filas?.length) && (
        <section className="ranking-lista" aria-label="Tabla del mes">
          {filas === null && <div className="row" style={{ justifyContent: 'center', padding: 20 }}><Spinner /></div>}
          {filas?.length === 0 && !error && <p className="muted">Aún no hay participantes con metas calculadas.</p>}
          {filas?.map((f) => (
            <div key={`${f.nombre}-${f.posicion}-${f.es_yo}`} className={`persona${f.es_yo ? ' yo' : ''}`}>
              <span className="pos num">{f.posicion}</span>
              <span className="av" style={{ background: f.es_yo ? undefined : colorDe(f.nombre) }}>{iniciales(f.nombre)}</span>
              <div className="t">
                <b>{f.nombre.split(' ')[0]}</b>
                <small>{f.verdes} en meta · {f.amarillos} {f.amarillos === 1 ? 'leve' : 'leves'} · {f.dias} {f.dias === 1 ? 'día' : 'días'}</small>
              </div>
              <div className="pts num">{f.puntos}<em> pts</em></div>
            </div>
          ))}
        </section>
      )}

      <section className="reglas">
        <h2>Cómo se suman</h2>
        <div className="kv"><span>Día en meta</span><b>2 pts</b></div>
        <div className="kv"><span>Hasta 10% sobre la meta</span><b>1 pt</b></div>
        <div className="kv"><span>Exceso o día muy bajo</span><b>0 pts</b></div>
        <small>
          Cada día usa su meta y el mismo color que ve en Mes; hoy suma en vivo. Empate: gana quien tenga más días en meta.
          El marcador vuelve a cero el día 1. Sus amigos ven su nombre y sus puntos, nunca sus calorías ni su peso.
        </small>
      </section>

      <button className="btn block invitar" onClick={() => abrir('amigos')}>
        <Icon name="mas" size={20} />
        {soloAmigos.length ? `Amigos (${soloAmigos.length}) · invitar más` : 'Invitar amigos'}
        {solicitudes.length > 0 && <span className="cta-aviso">{solicitudes.length}</span>}
      </button>

      {anterior && anterior.puntos > 0 && (
        <p className="muted" style={{ textAlign: 'center' }}>
          Ganador de {MESES[(m + 10) % 12].toLowerCase()}: <b>{anterior.es_yo ? 'usted' : anterior.nombre}</b> con {anterior.puntos} pts
        </p>
      )}
    </div>
  );
}
