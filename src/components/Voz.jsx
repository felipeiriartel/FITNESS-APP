import { useEffect, useRef, useState } from 'react';
import { Icon, Modal } from './ui.jsx';

const Reconocer = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

/**
 * Decir lo que comió. Usa el dictado del navegador (es-CL); el texto se puede corregir
 * y luego se calcula igual que «Escribir».
 */
export default function Voz({ onClose, abrir, tipoInicial }) {
  const [texto, setTexto] = useState('');
  const [oyendo, setOyendo] = useState(false);
  const [estado, setEstado] = useState(Reconocer
    ? 'Toque el micrófono y diga lo que comió, con cantidades.'
    : 'Este navegador no permite el dictado. Use el micrófono del teclado del teléfono o escriba aquí.');
  const rec = useRef(null);

  useEffect(() => () => rec.current?.abort?.(), []);

  function escuchar() {
    if (rec.current) {
      rec.current.stop();
      return;
    }
    if (!Reconocer) return;
    try {
      const r = new Reconocer();
      r.lang = 'es-CL';
      r.interimResults = true;
      r.continuous = false;
      const previo = texto.trim();
      r.onresult = (ev) => {
        const dicho = [...ev.results].map((x) => x[0].transcript).join(' ');
        setTexto(previo ? `${previo} ${dicho}` : dicho);
      };
      r.onerror = (ev) => {
        setEstado(ev.error === 'not-allowed'
          ? 'No hay permiso para usar el micrófono. Actívelo en el navegador o escriba aquí.'
          : 'No se pudo escuchar. Intente de nuevo o escriba aquí.');
      };
      r.onend = () => {
        rec.current = null;
        setOyendo(false);
        setEstado((e) => (e.startsWith('Escuchando') ? 'Revise el texto y toque Calcular.' : e));
      };
      rec.current = r;
      setOyendo(true);
      setEstado('Escuchando… toque de nuevo para terminar.');
      r.start();
    } catch {
      rec.current = null;
      setOyendo(false);
      setEstado('No se pudo abrir el micrófono. Escriba aquí lo que comió.');
    }
  }

  return (
    <Modal title="Dígalo" onClose={onClose} footer={
      <button className="btn primary big block" disabled={!texto.trim()}
        onClick={() => abrir('texto', { descripcion: texto.trim(), tipo: tipoInicial, auto: true })}>
        <Icon name="ia" /> Calcular
      </button>
    }>
      <div className={`stack voz${oyendo ? ' oyendo' : ''}`}>
        <div className="voz-centro">
          <button className="mic" onClick={escuchar} disabled={!Reconocer} aria-pressed={oyendo}
            aria-label={oyendo ? 'Terminar de escuchar' : 'Empezar a escuchar'}>
            <Icon name="mic" size={40} />
          </button>
          <div className="ondas" aria-hidden="true"><i /><i /><i /><i /><i /></div>
          <p role="status">{estado}</p>
        </div>
        <textarea value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Lo que comió"
          placeholder="Ej.: dos huevos revueltos y una marraqueta con palta" />
      </div>
    </Modal>
  );
}
