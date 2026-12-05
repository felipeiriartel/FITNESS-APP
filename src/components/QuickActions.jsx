import { todayISO } from '../lib/dates.js';
import { TIPOS_COMIDA } from '../lib/calc.js';
import { Icon, Modal } from './ui.jsx';

/**
 * Hoja que abre el botón +: la foto como acción principal y el resto en una lista.
 * tipo: si viene de un hueco de la carta («Agregar once»), la comida va a ese momento.
 */
export default function QuickActions({ fecha, onClose, abrir, tipo }) {
  const esHoy = fecha === todayISO();
  const d = tipo ? { tipo } : undefined;
  const nombreTipo = TIPOS_COMIDA.find((t) => t.id === tipo)?.label;
  const Op = ({ id, icono, titulo, sub, datos = d }) => (
    <button className="op" onClick={() => abrir(id, datos)}>
      <Icon name={icono} size={24} />
      <span>{titulo}{sub && <small>{sub}</small>}</span>
      <Icon name="der" size={20} className="chev" />
    </button>
  );
  return (
    <Modal title={nombreTipo ? `Agregar ${nombreTipo.toLowerCase()}` : esHoy ? 'Registrar' : 'Registrar en el día elegido'} onClose={onClose}>
      <div className="stack registrar">
        <button className="btn btn-foto" onClick={() => abrir('comida', d)}>
          <Icon name="camara" size={30} />
          <span>Fotografiar comida<small>La IA calcula calorías y proteína</small></span>
        </button>
        <div className="lista-op">
          <Op id="texto" icono="editar" titulo="Escribir lo que comió" sub="Sin foto, con porciones" />
          <Op id="voz" icono="mic" titulo="Decirlo en voz alta" sub="Más rápido que escribir" />
          <Op id="favoritas" icono="estrella" titulo="Frecuentes y alimentos" sub="Repetir con un toque o buscar un alimento" />
          <Op id="codigo" icono="codigo" titulo="Código de barras" sub="Productos envasados" />
          {!tipo && (
            <>
              <Op id="ejercicio" icono="ejercicio" titulo="Ejercicio" sub="Pesas, fútbol, caminata" />
              <Op id="peso" icono="peso" titulo="Peso" sub="Y cintura" />
              <Op id="sugerir" icono="idea" titulo="¿Qué puedo comer?" sub="Ideas con lo que le queda" />
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
