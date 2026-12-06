import { useState } from 'react';
import { useData } from '../data.jsx';
import { MOMENTOS, aHHMM, aMin, aplicarTema, guardarHorarios, guardarTema, horarios } from '../lib/preferencias.js';
import { vibrar } from '../lib/tacto.js';
import { TIPOS_COMIDA } from '../lib/calc.js';
import { Icon, Logo, useToast } from './ui.jsx';

const OPCIONES = [
  { id: 'pasteleria', titulo: 'Pastelería', texto: 'Claro y cálido: bloques de color, esquinas redondas y letra grotesca en negrita.' },
  { id: 'amarillo', titulo: 'Amarillo y negro', texto: 'Oscuro y sobrio: un solo color de acción y una letra más formal.' },
];

/** Vista previa en miniatura de cada diseño (se dibuja con los colores del tema, no con una foto). */
function Muestra({ id }) {
  return (
    <div className="muestra" data-tema={id} aria-hidden="true">
      <div className="m-resumen"><span className="m-pill">En meta</span><b>580</b><small>kcal le quedan</small><i /></div>
      <div className="m-carta"><span /><span /><span /></div>
      <div className="m-duo"><span /><span /></div>
    </div>
  );
}

/** Se muestra una sola vez, en el primer inicio después del rediseño. */
export function ElegirDiseno({ actual, onElegido }) {
  const { userId } = useData();
  const [sel, setSel] = useState(actual ?? 'pasteleria');
  const [ocupado, setOcupado] = useState(false);
  // Al elegir, toda la pantalla se pinta con ese diseño: se ve antes de confirmar.
  const elegir = (id) => {
    if (id === sel) return;
    vibrar('toque');
    setSel(id);
    aplicarTema(id);
  };
  async function confirmar() {
    setOcupado(true);
    await guardarTema(userId, sel);
    onElegido(sel);
  }
  return (
    <div className="elegir-diseno" role="dialog" aria-modal="true" aria-labelledby="elegir-titulo">
      <div className="elegir-cab">
        <Logo alto={30} />
        <h1 id="elegir-titulo">Comidia tiene diseño nuevo</h1>
        <p>Elija cómo quiere verla. Puede cambiarlo cuando quiera en Ajustes.</p>
      </div>
      <div className="elegir-opciones" role="radiogroup" aria-label="Diseño">
        {OPCIONES.map((o, i) => (
          <button key={o.id} role="radio" aria-checked={sel === o.id} className={`elegir-op${sel === o.id ? ' on' : ''}`}
            style={{ '--n': i }} onClick={() => elegir(o.id)}>
            <Muestra id={o.id} />
            <span className="elegir-txt">
              <b>{o.titulo}</b>
              <small>{o.texto}</small>
            </span>
            <span className="elegir-check" aria-hidden="true"><Icon name="check" size={18} stroke={3} /></span>
          </button>
        ))}
      </div>
      <button className="btn primary big block" disabled={ocupado} onClick={confirmar}>
        Usar {OPCIONES.find((o) => o.id === sel).titulo.toLowerCase()}
      </button>
    </div>
  );
}

/** Sección de Ajustes: cambiar de diseño. */
export function DisenoAjustes({ tema, onCambiar }) {
  const { userId } = useData();
  const toast = useToast();
  async function cambiar(id) {
    if (id === tema) return;
    await guardarTema(userId, id);
    onCambiar(id);
    toast(`Diseño cambiado a ${OPCIONES.find((o) => o.id === id).titulo.toLowerCase()}`);
  }
  return (
    <section className="card stack">
      <h2>Diseño</h2>
      <div className="elegir-opciones compacto" role="radiogroup" aria-label="Diseño">
        {OPCIONES.map((o) => (
          <button key={o.id} role="radio" aria-checked={tema === o.id} className={`elegir-op${tema === o.id ? ' on' : ''}`}
            onClick={() => cambiar(o.id)}>
            <Muestra id={o.id} />
            <span className="elegir-txt"><b>{o.titulo}</b></span>
            <span className="elegir-check" aria-hidden="true"><Icon name="check" size={18} stroke={3} /></span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** Sección de Ajustes: hora en que empieza cada comida. Con esto se elige sola la comida al registrar. */
export function HorariosAjustes() {
  const { userId } = useData();
  const [hor, setHor] = useState(() => ({ ...horarios() }));
  const label = (id) => TIPOS_COMIDA.find((t) => t.id === id)?.label;

  function mover(mom, delta) {
    const i = MOMENTOS.indexOf(mom);
    const min = i > 0 ? aMin(hor[MOMENTOS[i - 1]]) + 60 : 180;
    const max = i < MOMENTOS.length - 1 ? aMin(hor[MOMENTOS[i + 1]]) - 60 : 1410;
    const nuevo = { ...hor, [mom]: aHHMM(Math.min(max, Math.max(min, aMin(hor[mom]) + delta))) };
    setHor(nuevo);
    guardarHorarios(userId, nuevo);
  }

  const rango = (mom) => {
    const i = MOMENTOS.indexOf(mom);
    const fin = aMin(hor[MOMENTOS[(i + 1) % MOMENTOS.length]]);
    return `${hor[mom]} a ${aHHMM((fin + 1440 - 1) % 1440)}`;
  };

  return (
    <section className="card stack" id="horarios">
      <h2>Horarios de comida</h2>
      <p className="muted">Al registrar, la comida se elige sola según la hora. Ajuste cuándo empieza cada una.</p>
      <div className="stack" style={{ gap: 8 }}>
        {MOMENTOS.map((m) => (
          <div className="hor-fila" key={m}>
            <div className="t"><b>{label(m)}</b><small className="num">{rango(m)}</small></div>
            <div className="paso-n">
              <button onClick={() => mover(m, -30)} aria-label={`${label(m)} 30 minutos antes`}><Icon name="menos" size={16} stroke={2.4} /></button>
              <span className="num">{hor[m]}</span>
              <button onClick={() => mover(m, 30)} aria-label={`${label(m)} 30 minutos después`}><Icon name="mas" size={16} stroke={2.4} /></button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
