import { useEffect, useRef, useState } from 'react';
import { buscarPorCodigo } from '../lib/openfoodfacts.js';
import { momentoPorHora } from '../lib/preferencias.js';
import { Porcion } from './Frecuentes.jsx';
import { ErrorBox, Icon, Modal, Spinner } from './ui.jsx';

const FORMATOS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'];

/** Lector nativo del teléfono (Chrome en Android, Safari reciente). Si no existe, se usa ZXing. */
async function lectorNativo() {
  if (!('BarcodeDetector' in window)) return null;
  try {
    const soportados = await window.BarcodeDetector.getSupportedFormats();
    const formats = FORMATOS.filter((f) => soportados.includes(f));
    return formats.length ? new window.BarcodeDetector({ formats }) : null;
  } catch {
    return null;
  }
}

/**
 * Código de barras, como en el rediseño: visor con barrido, o los números a mano.
 * Busca el producto en Open Food Facts (o en la copia del teléfono si ya se escaneó)
 * y abre la hoja de porción con medidas caseras (la de la etiqueta, porción y envase).
 */
export default function BarcodeScanner({ fecha, onClose, abrir }) {
  const videoRef = useRef(null);
  const fotoRef = useRef(null);
  const detener = useRef(() => {});
  const [fase, setFase] = useState('camara'); // camara | buscando | noEncontrado | porcion
  const [camaraError, setCamaraError] = useState(null);
  const [codigo, setCodigo] = useState('');
  const [alimento, setAlimento] = useState(null);
  const [noEncontrado, setNoEncontrado] = useState(null);
  const [error, setError] = useState(null);

  // Cámara encendida solo mientras se escanea.
  useEffect(() => {
    if (fase !== 'camara') return undefined;
    let cancelado = false;
    let leido = false;
    const alLeer = (texto) => {
      if (leido || cancelado) return;
      leido = true;
      navigator.vibrate?.(60);
      consultar(texto);
    };
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('sin-camara');
        const nativo = await lectorNativo();
        if (cancelado) return;
        if (nativo) {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false,
          });
          if (cancelado) { stream.getTracks().forEach((t) => t.stop()); return; }
          const v = videoRef.current;
          v.srcObject = stream;
          await v.play().catch(() => {});
          let timer = null;
          const ciclo = async () => {
            if (cancelado || leido) return;
            try {
              if (v.readyState >= 2) {
                const r = await nativo.detect(v);
                if (r[0]?.rawValue) return alLeer(r[0].rawValue);
              }
            } catch { /* cuadro sin código */ }
            timer = setTimeout(ciclo, 120);
          };
          ciclo();
          detener.current = () => {
            clearTimeout(timer);
            stream.getTracks().forEach((t) => t.stop());
          };
        } else {
          const { BrowserMultiFormatReader } = await import('@zxing/browser');
          if (cancelado) return;
          const controls = await new BrowserMultiFormatReader().decodeFromConstraints(
            { video: { facingMode: { ideal: 'environment' } } },
            videoRef.current,
            (resultado) => { if (resultado) alLeer(resultado.getText()); },
          );
          if (cancelado) controls.stop();
          else detener.current = () => controls.stop();
        }
      } catch (e) {
        if (!cancelado) {
          setCamaraError(e?.name === 'NotAllowedError'
            ? 'No hay permiso para usar la cámara. Puede permitirlo en los ajustes del navegador, o escribir los números.'
            : 'No se pudo abrir la cámara. Puede fotografiar el código o escribir los números.');
        }
      }
    })();
    return () => {
      cancelado = true;
      detener.current();
      detener.current = () => {};
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fase]);

  async function consultar(cod) {
    detener.current();
    setError(null);
    setCodigo(String(cod).replace(/\D/g, ''));
    setFase('buscando');
    try {
      const r = await buscarPorCodigo(cod);
      if (r?.alimento) {
        setAlimento(r.alimento);
        setFase('porcion');
      } else {
        setNoEncontrado(r?.sinNutricion ? { nombre: r.nombre } : { codigo: String(cod).replace(/\D/g, '') });
        setFase('noEncontrado');
      }
    } catch (e) {
      setError(e.message);
      setFase('camara');
    }
  }

  async function leerFoto(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      const nativo = await lectorNativo();
      if (nativo) {
        const r = await nativo.detect(await createImageBitmap(file));
        if (r[0]?.rawValue) return consultar(r[0].rawValue);
      }
      const url = URL.createObjectURL(file);
      try {
        const { BrowserMultiFormatReader } = await import('@zxing/browser');
        const resultado = await new BrowserMultiFormatReader().decodeFromImageUrl(url);
        consultar(resultado.getText());
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch {
      setError('No se pudo leer el código en la foto. Intente más cerca y con buena luz, o escriba los números.');
    }
  }

  const otraVez = () => {
    setAlimento(null);
    setNoEncontrado(null);
    setCamaraError(null);
    setFase('camara');
  };

  if (fase === 'porcion' && alimento) {
    return <Porcion alimento={alimento} fecha={fecha} tipo={momentoPorHora()} conFrecuente onClose={otraVez} onAgregado={onClose} />;
  }

  return (
    <Modal title="Código de barras" onClose={onClose}>
      <div className="stack codigo">
        {fase === 'camara' && (
          <>
            {!camaraError ? (
              <div className="escaner">
                <video ref={videoRef} muted playsInline />
                <span className="barrido" aria-hidden="true" />
                <p>Apunte al código del envase</p>
              </div>
            ) : (
              <div className="alert warn">{camaraError}</div>
            )}
            <ErrorBox>{error}</ErrorBox>
            <span className="lbl">O escriba los números</span>
            <form className="row" onSubmit={(e) => { e.preventDefault(); if (codigo.length >= 6) consultar(codigo); }}>
              <label className="buscador grow">
                <Icon name="codigo" size={20} />
                <input inputMode="numeric" placeholder="7802900…" value={codigo} autoComplete="off" aria-label="Números del código de barras"
                  onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))} />
              </label>
              <button className="btn primary" disabled={codigo.length < 6}>Buscar</button>
            </form>
            <button className="btn ghost block" onClick={() => fotoRef.current?.click()}>
              <Icon name="galeria" /> Leer el código desde una foto
            </button>
            <input ref={fotoRef} type="file" accept="image/*" hidden onChange={leerFoto} />
          </>
        )}

        {fase === 'buscando' && <div className="empty"><Spinner />Buscando el producto {codigo}…</div>}

        {fase === 'noEncontrado' && (
          <div className="stack">
            <div className="empty">
              <Icon name="buscar" size={40} stroke={1.6} />
              {noEncontrado?.nombre
                ? <>Encontramos <b>{noEncontrado.nombre}</b>, pero no tiene información nutricional registrada.</>
                : <>El código {noEncontrado?.codigo} no está en la base de productos.</>}
            </div>
            <p className="muted" style={{ textAlign: 'center' }}>Fotografíe la tabla nutricional del envase y la IA la leerá por usted.</p>
            <button className="btn primary big block" onClick={() => abrir('comida')}><Icon name="camara" /> Fotografiar la etiqueta</button>
            <button className="btn ghost block" onClick={otraVez}>Escanear otro código</button>
          </div>
        )}
        <small className="muted" style={{ textAlign: 'center' }}>Datos de Open Food Facts, base abierta mantenida por voluntarios. Revise la etiqueta si algo no calza.</small>
      </div>
    </Modal>
  );
}
