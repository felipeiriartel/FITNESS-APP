import { useEffect, useRef, useState } from 'react';
import { vibrar } from '../lib/tacto.js';
import { createPortal } from 'react-dom';
import { supabase, mensajeError } from '../lib/supabase.js';
import { comprimirImagen } from '../lib/image.js';
import { TIPOS_COMIDA } from '../lib/calc.js';
import { fmt, uuid } from '../lib/format.js';
import { useData } from '../data.jsx';
import { useSocial } from '../social.jsx';
import { ErrorBox, Icon, Modal, Spinner, quieto, useToast } from './ui.jsx';
import CameraCapture from './CameraCapture.jsx';
import { Miniatura } from './Frecuentes.jsx';
import { momentoPorHora } from '../lib/preferencias.js';
import { PALTA } from '../lib/ilustraciones.js';

/** Preparación: el aceite casi no se ve en la foto. Ajusta solo los alimentos grasos. */
const PREPARACION = [
  { id: 'sin', label: 'Sin aceite', f: 0.85, texto: 'sin aceite ni mantequilla' },
  { id: 'poco', label: 'Poco aceite', f: 1, texto: 'con poco aceite o mantequilla (alrededor de una cucharadita)' },
  { id: 'frito', label: 'Frito', f: 1.25, texto: 'frito o con bastante aceite o mantequilla' },
];
const ES_GRASA = /aceite|mantequilla|margarina|mayonesa|manteca|aderezo|fritura|frit/i;

/** Texto extra para la IA: escala de la foto guiada y forma de preparación. */
function contextoExtra(foto, prep) {
  const partes = [];
  const g = foto?.guia;
  if (g) {
    partes.push(g.platoCm
      ? `Foto tomada desde arriba con guía: el plato ocupa el círculo central y mide ${g.platoCm} cm de diámetro; el ancho total de la imagen equivale a unos ${g.anchoCm} cm. Use esa escala para estimar el tamaño y el volumen de cada porción.`
      : 'Foto tomada desde arriba con el plato centrado y ocupando casi toda la imagen.');
  }
  const t = PREPARACION.find((x) => x.id === prep)?.texto;
  if (t && prep !== 'poco') partes.push(`Preparación indicada por la persona: ${t}.`);
  return partes.join(' ');
}

/** Comida que corresponde a la hora, según los horarios de la persona (Ajustes). */
export function tipoPorHora(d = new Date()) {
  return momentoPorHora(d);
}

const itemVacio = () => ({ nombre: '', cantidad: '', gramos: 0, kcal: 0, proteina_g: 0, carbohidratos_g: 0, grasas_g: 0 });
const n = (v) => {
  const x = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(x) && x >= 0 ? x : 0;
};

/** Convierte una comida guardada en los valores iniciales del formulario de edición. */
export function desdeComida(c) {
  const items = Array.isArray(c.items) && c.items.length
    ? c.items
    : [{ nombre: c.description, cantidad: '', gramos: 0, kcal: c.kcal, proteina_g: c.protein_g, carbohidratos_g: c.carbs_g, grasas_g: c.fat_g }];
  return {
    titulo: 'Editar comida', tipo: c.meal_type, nombre: c.description,
    items: items.map((it) => ({ ...itemVacio(), ...it })),
  };
}

const PORCIONES = [[0.5, '½'], [1, '1'], [1.5, '1½'], [2, '2']];
const escalar = (it, f, soloGrasa = false) => ({
  ...it,
  gramos: Math.round(n(it.gramos) * f),
  kcal: Math.round(n(it.kcal) * f),
  proteina_g: soloGrasa ? it.proteina_g : Math.round(n(it.proteina_g) * f * 10) / 10,
  carbohidratos_g: soloGrasa ? it.carbohidratos_g : Math.round(n(it.carbohidratos_g) * f * 10) / 10,
  grasas_g: Math.round(n(it.grasas_g) * f * 10) / 10,
});
const pasoGramos = (g) => (g < 30 ? 5 : g < 100 ? 10 : 25);
const fracc = (f) => (f === 0.5 ? '½' : f % 1 === 0.5 ? `${Math.floor(f)}½` : fmt(f, f % 1 ? 2 : 0));

/** Pantalla de espera mientras la IA trabaja: la palta flota y los pasos se van marcando. */
export function Analizando({ conFoto }) {
  const [paso, setPaso] = useState(0);
  useEffect(() => {
    const t = [setTimeout(() => setPaso(1), 500), setTimeout(() => setPaso(2), 1050), setTimeout(() => setPaso(3), 2600)];
    return () => t.forEach(clearTimeout);
  }, []);
  return createPortal(
    <div className="analisis" role="status" aria-live="polite">
      <img className="palta" src={PALTA} alt="" />
      <h2>{conFoto ? 'Analizando el plato' : 'Calculando su comida'}</h2>
      <p>{conFoto ? 'Identificando ingredientes y estimando porciones con el tamaño del plato.' : 'Leyendo su descripción y estimando las porciones.'}</p>
      <div className="pasos">
        {['Ingredientes', 'Porciones en gramos', 'Calorías y proteína'].map((t, i) => (
          <div key={t} className={paso > i ? 'ok' : ''}><i />{t}</div>
        ))}
      </div>
    </div>,
    document.body,
  );
}

/**
 * Registro de una comida, como en el rediseño:
 * foto → cámara con círculo guía → escribir detalles (opcional) → «Calcular» → «Analizando el plato» → hoja de resultado.
 * texto → «¿Qué comió?» → «Calculando» → hoja de resultado.
 * editar → hoja corta (momento y porción) con opción de ajustar ingredientes.
 * inicial → hoja de resultado con los valores precargados (código de barras, sugerencia, compartida).
 * La foto solo se usa para el análisis; se guarda únicamente si la comida se guarda como frecuente.
 */
export default function MealForm({ fecha, onClose, modo = 'foto', inicial: inicialProp, editar, tipoInicial, descripcionInicial, autoAnalizar }) {
  const inicial = inicialProp ?? (editar ? desdeComida(editar) : undefined);
  const { userId, reload, favorites = [] } = useData();
  const toast = useToast();
  const [vista, setVista] = useState(editar ? 'editar' : inicial ? 'resultado' : modo === 'foto' ? 'camara' : 'captura');
  const [tipo, setTipo] = useState(inicial?.tipo ?? tipoInicial ?? tipoPorHora());
  const [conFoto, setConFoto] = useState(modo !== 'texto');
  const [foto, setFoto] = useState(null); // { blob, base64, preview, guia }
  const [descripcion, setDescripcion] = useState(descripcionInicial ?? '');
  const [porcion, setPorcion] = useState(1);
  const [respuestas, setRespuestas] = useState('');
  const [verDetalle, setVerDetalle] = useState(false);
  const [resultado, setResultado] = useState(null);
  const [items, setItems] = useState(inicial?.items ?? []);
  const [nombre, setNombre] = useState(inicial?.nombre ?? '');
  const [aMano, setAMano] = useState(false);
  const [guardarFav, setGuardarFav] = useState(false);
  const { soloAmigos = [] } = useSocial() ?? {};
  const [compartirCon, setCompartirCon] = useState([]);
  const [estado, setEstado] = useState('editando'); // editando | analizando | guardando
  const [error, setError] = useState(null);
  const [camaraNativa, setCamaraNativa] = useState(false);
  const [prep, setPrep] = useState('poco');
  const camaraRef = useRef(null);
  const galeriaRef = useRef(null);
  const autoHecho = useRef(false);

  useEffect(() => {
    // Desde la voz: se calcula apenas se abre.
    if (autoAnalizar && !autoHecho.current && descripcionInicial?.trim()) {
      autoHecho.current = true;
      analizar({});
    }
  });

  const total = items.reduce(
    (a, it) => ({ kcal: a.kcal + n(it.kcal), p: a.p + n(it.proteina_g), c: a.c + n(it.carbohidratos_g), g: a.g + n(it.grasas_g) }),
    { kcal: 0, p: 0, c: 0, g: 0 },
  );
  const ocupado = estado !== 'editando';

  async function usarArchivo(file) {
    setError(null);
    try {
      const f = await comprimirImagen(file);
      setFoto(f);
      setConFoto(true);
      // Primero a la pantalla de escribir; se calcula recién al tocar «Calcular».
      setVista('captura');
    } catch (err) {
      setError(err.message);
      setVista('captura');
    }
  }
  async function elegirFoto(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) usarArchivo(file);
  }
  function abrirCamara() {
    if (camaraNativa) camaraRef.current?.click();
    else setVista('camara');
  }

  async function analizar({ fotoUsar = foto, conRespuestas = false } = {}) {
    if (!fotoUsar && !descripcion.trim()) {
      setError(conFoto ? 'Agregue una foto o describa el alimento.' : 'Escriba qué comió y en qué cantidad.');
      setVista('captura');
      return;
    }
    setEstado('analizando');
    setError(null);
    const inicio = Date.now();
    const { data, error: err } = await supabase.functions.invoke('analyze-meal', {
      body: {
        image_base64: fotoUsar?.base64,
        media_type: 'image/jpeg',
        description: [descripcion.trim(), contextoExtra(fotoUsar, prep)].filter(Boolean).join('\n'),
        meal_type: TIPOS_COMIDA.find((t) => t.id === tipo)?.label,
        answers: conRespuestas ? respuestas : undefined,
      },
    });
    // Que la palta alcance a verse aunque la respuesta llegue muy rápido.
    const espera = (quieto() ? 0 : 1400) - (Date.now() - inicio);
    if (espera > 0) await new Promise((r) => setTimeout(r, espera));
    setEstado('editando');
    if (err || data?.error) {
      setError(data?.error ?? (await mensajeError(err)));
      setVista(resultado ? 'resultado' : 'captura');
      return;
    }
    setResultado(data);
    setItems(data.items.length ? data.items : [itemVacio()]);
    setNombre(data.plato);
    setRespuestas('');
    setVerDetalle(false);
    setAMano(false);
    setVista('resultado');
  }

  function editarItem(i, campo, valor) {
    setItems((prev) => prev.map((it, j) => (j === i ? { ...it, [campo]: valor } : it)));
  }
  function moverItem(i, dir) {
    setItems((prev) => prev.map((it, j) => {
      if (j !== i) return it;
      const g = n(it.gramos);
      if (g > 0) {
        const p = pasoGramos(g);
        const ng = Math.max(p, Math.round((g + dir * p) / p) * p);
        return ng === g ? it : escalar(it, ng / g);
      }
      const f = it._f ?? 1;
      const nf = Math.max(0.25, f + dir * 0.25);
      return nf === f ? it : { ...escalar(it, nf / f), _f: nf };
    }));
  }
  function cambiarPrep(id) {
    const antes = PREPARACION.find((x) => x.id === prep).f;
    const ahora = PREPARACION.find((x) => x.id === id).f;
    setPrep(id);
    setItems((prev) => prev.map((it) => (ES_GRASA.test(it.nombre) ? escalar(it, ahora / antes, true) : it)));
  }
  function cambiarPorcion(nueva) {
    const f = nueva / porcion;
    setItems((prev) => prev.map((it) => escalar(it, f)));
    setPorcion(nueva);
  }

  function filaComida() {
    const validos = items.filter((it) => String(it.nombre).trim() || n(it.kcal) > 0);
    const limpios = validos.map(({ _f, ...it }) => ({
      ...it, kcal: Math.round(n(it.kcal)), proteina_g: n(it.proteina_g), carbohidratos_g: n(it.carbohidratos_g), grasas_g: n(it.grasas_g),
    }));
    const desc = nombre.trim() || limpios.map((it) => it.nombre).join(', ') || 'Comida';
    return {
      limpios,
      fila: {
        user_id: userId, log_date: fecha, meal_type: tipo, description: desc,
        kcal: Math.round(total.kcal), protein_g: Math.round(total.p * 10) / 10,
        carbs_g: Math.round(total.c * 10) / 10, fat_g: Math.round(total.g * 10) / 10,
        items: limpios,
        ai_confidence: resultado?.confianza ?? inicial?.confianza ?? null,
        source: resultado || inicial?.fuente === 'ia' ? 'ia' : 'manual',
        photo_path: null,
      },
    };
  }

  async function guardar() {
    const { limpios, fila } = filaComida();
    if (!limpios.length) {
      setError('Agregue al menos un alimento con calorías.');
      return;
    }
    setEstado('guardando');
    setError(null);
    try {
      let fotoFavorita = null;
      if (guardarFav && foto?.blob) {
        fotoFavorita = `${userId}/frecuentes/${uuid()}.jpg`;
        const up = await supabase.storage.from('meal-photos').upload(fotoFavorita, foto.blob, { contentType: 'image/jpeg' });
        if (up.error) fotoFavorita = null;
      }
      let nueva = null;
      if (editar) {
        const { error: e1 } = await supabase.from('meals').update({
          meal_type: fila.meal_type, description: fila.description, kcal: fila.kcal,
          protein_g: fila.protein_g, carbs_g: fila.carbs_g, fat_g: fila.fat_g, items: fila.items,
        }).eq('id', editar.id);
        if (e1) throw e1;
      } else {
        const { data, error: e1 } = await supabase.from('meals').insert(fila).select('id');
        if (e1) throw e1;
        vibrar('ok');
        nueva = data?.[0]?.id ?? null;
      }
      let compartida = '';
      if (compartirCon.length) {
        const { error: e3 } = await supabase.from('comidas_compartidas').insert(compartirCon.map((para) => ({
          de_user: userId, para_user: para, log_date: fecha, meal_type: fila.meal_type, description: fila.description,
          kcal: fila.kcal, protein_g: fila.protein_g, carbs_g: fila.carbs_g, fat_g: fila.fat_g, items: fila.items,
        })));
        compartida = e3 ? ' (no se pudo compartir)' : ` y compartida con ${compartirCon.length === 1 ? '1 amigo' : `${compartirCon.length} amigos`}`;
      }
      if (guardarFav) {
        const { error: e2 } = await supabase.from('favorite_meals').insert({
          user_id: userId, name: fila.description, meal_type: tipo, kcal: fila.kcal,
          protein_g: fila.protein_g, carbs_g: fila.carbs_g, fat_g: fila.fat_g, items: limpios, photo_path: fotoFavorita,
        });
        if (e2) throw e2;
      }
      const etiqueta = TIPOS_COMIDA.find((t) => t.id === tipo)?.label ?? '';
      if (editar) toast(`Cambios guardados${compartida}`);
      else {
        toast(`Guardado en ${etiqueta.toLowerCase()}: ${fmt(fila.kcal)} kcal${compartida}`, 'ok', nueva ? async () => {
          await supabase.from('meals').delete().eq('id', nueva);
          reload();
        } : undefined);
      }
      await reload();
      onClose(true);
    } catch (e) {
      setError(e.message ?? String(e));
      setEstado('editando');
    }
  }

  async function eliminar() {
    setEstado('guardando');
    const { error: e } = await supabase.from('meals').delete().eq('id', editar.id);
    if (e) {
      setError(e.message);
      setEstado('editando');
      return;
    }
    const copia = { ...editar };
    toast(`Se eliminó ${editar.description}`, 'ok', async () => {
      const { de_nombre, ...fila } = copia; // eslint-disable-line no-unused-vars
      await supabase.from('meals').insert(fila);
      reload();
    });
    await reload();
    onClose(true);
  }

  async function aFrecuentes() {
    const { limpios, fila } = filaComida();
    const yaEsta = favorites.some((f) => f.name.trim().toLowerCase() === fila.description.trim().toLowerCase());
    if (yaEsta) return toast('Ya está en sus frecuentes');
    const { error: e } = await supabase.from('favorite_meals').insert({
      user_id: userId, name: fila.description, meal_type: tipo, kcal: fila.kcal,
      protein_g: fila.protein_g, carbs_g: fila.carbs_g, fat_g: fila.fat_g, items: limpios,
    });
    if (e) return setError(e.message);
    toast('Guardada en frecuentes');
    reload();
  }

  const chipsMomento = (
    <div className="chips fila-chips momentos" role="radiogroup" aria-label="Momento">
      {TIPOS_COMIDA.map((t) => (
        <button key={t.id} role="radio" aria-checked={tipo === t.id} className={`chip${tipo === t.id ? ' on' : ''}`} onClick={() => setTipo(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  );
  const inputs = (
    <>
      <input ref={camaraRef} type="file" accept="image/*" capture="environment" hidden onChange={elegirFoto} />
      <input ref={galeriaRef} type="file" accept="image/*" hidden onChange={elegirFoto} />
    </>
  );
  const espera = estado === 'analizando' && <Analizando conFoto={Boolean(foto)} />;

  /* ---------- Cámara ---------- */
  if (vista === 'camara') {
    return (
      <>
        <CameraCapture
          onClose={() => (foto || resultado ? setVista(resultado ? 'resultado' : 'captura') : onClose(false))}
          onCapture={(f) => { setFoto(f); setConFoto(true); setError(null); setVista('captura'); }}
          onGaleria={usarArchivo}
          onFallback={() => {
            setCamaraNativa(true);
            setVista('captura');
            setError('No se pudo abrir la cámara con guía. Toque «Tomar foto» para usar la cámara del teléfono.');
          }}
        />
        {espera}
      </>
    );
  }

  /* ---------- Editar una comida de la carta ---------- */
  // Compartir con amigos que comieron lo mismo (al guardar se les envía una copia).
  const bloqueCompartir = soloAmigos.length > 0 && !inicial?.compartida && (
    <div className="stack compartir" style={{ gap: 6 }}>
      <span className="compartir-titulo"><Icon name="compartir" size={18} /> ¿Alguien comió lo mismo? Compártalo</span>
      <div className="chips compact">
        {soloAmigos.map((a) => {
          const on = compartirCon.includes(a.user_id);
          return (
            <button type="button" key={a.user_id} className={`chip${on ? ' on' : ''}`} aria-pressed={on}
              onClick={() => setCompartirCon((p) => (on ? p.filter((x) => x !== a.user_id) : [...p, a.user_id]))}>
              {a.nombre.split(' ')[0]}
            </button>
          );
        })}
      </div>
    </div>
  );

  if (vista === 'editar') {
    return (
      <Modal title="Editar" onClose={() => onClose(false)}>
        <div className="stack editar-comida">
          <div className="edit-top">
            <Miniatura nombre={nombre || editar.description} tipo={tipo} />
            <input className="nombre-in" value={nombre} onChange={(e) => setNombre(e.target.value)} aria-label="Nombre" />
          </div>
          <span className="lbl">Momento</span>
          {chipsMomento}
          <span className="lbl">Porción</span>
          <div className="chips fila-chips porciones" role="radiogroup" aria-label="Porción">
            {PORCIONES.map(([v, t]) => (
              <button key={v} role="radio" aria-checked={porcion === v} className={`chip${porcion === v ? ' on' : ''}`} onClick={() => cambiarPorcion(v)}>{t}</button>
            ))}
          </div>
          <div className="totales">
            <span>Calorías <b className="num">{fmt(total.kcal)} kcal</b></span>
            <span>Proteína <b className="num">{fmt(total.p)} g</b></span>
          </div>
          {bloqueCompartir}
          <ErrorBox>{error}</ErrorBox>
          <button className="btn primary big block" disabled={ocupado} onClick={guardar}>
            {estado === 'guardando' ? <><Spinner /> Guardando…</> : compartirCon.length ? 'Guardar y compartir' : 'Guardar cambios'}
          </button>
          <div className="dos-btn">
            <button className="btn" disabled={ocupado} onClick={aFrecuentes}><Icon name="estrella" size={20} /> Guardar en frecuentes</button>
            <button className="btn peligro" disabled={ocupado} onClick={eliminar}>Eliminar</button>
          </div>
          <button className="link-mini centro" onClick={() => setVista('resultado')}>Ajustar ingredientes uno por uno</button>
        </div>
      </Modal>
    );
  }

  /* ---------- Escribir o describir (y respaldo si no abre la cámara) ---------- */
  if (vista === 'captura') {
    const pie = (
      <button className="btn primary big block" disabled={ocupado} onClick={() => analizar({})}>
        Calcular
      </button>
    );
    return (
      <>
        <Modal title={conFoto ? 'Fotografiar comida' : '¿Qué comió?'} onClose={() => onClose(false)} footer={pie}>
          <div className="stack">
            {conFoto && (foto ? (
              <div className="stack" style={{ gap: 6 }}>
                <img src={foto.preview} alt="Foto de la comida" className={`preview-img${foto.guia ? ' circulo' : ''}`} />
                <div className="photo-change">
                  <button className="btn small ghost" disabled={ocupado} onClick={abrirCamara}><Icon name="camara" size={20} /> Otra foto</button>
                  <button className="btn small ghost" disabled={ocupado} onClick={() => galeriaRef.current?.click()}><Icon name="galeria" size={20} /> De la galería</button>
                </div>
              </div>
            ) : (
              <div className="photo-picks">
                <button className="photo-pick" onClick={abrirCamara}><Icon name="camara" size={34} stroke={1.8} /><b>Tomar foto</b></button>
                <button className="photo-pick" onClick={() => galeriaRef.current?.click()}><Icon name="galeria" size={34} stroke={1.8} /><b>Elegir de la galería</b></button>
              </div>
            ))}
            <label className="lbl" htmlFor="txtComida" style={{ marginTop: 0 }}>
              {conFoto ? 'Datos que ayudan (opcional): porción, gramos, marca' : 'Describa el plato con porciones'}
            </label>
            <textarea id="txtComida" className="txt" value={descripcion} onChange={(e) => setDescripcion(e.target.value)} autoFocus={!conFoto}
              placeholder={conFoto ? 'Ej.: pechuga de 150 g, una taza de arroz' : 'Ej.: hamburguesa casera, pan de hamburguesa, 1 lámina de queso, poca mayo'} />
            <ErrorBox>{error}</ErrorBox>
            <div className="row" style={{ justifyContent: 'center', gap: 4, flexWrap: 'wrap' }}>
              {!conFoto && <button className="btn small ghost" disabled={ocupado} onClick={() => { setConFoto(true); abrirCamara(); }}>Agregar una foto</button>}
              <button className="btn small ghost" disabled={ocupado} onClick={() => { setItems([itemVacio()]); setAMano(true); setVista('resultado'); }}>Ingresar los valores a mano</button>
            </div>
          </div>
          {inputs}
        </Modal>
        {espera}
      </>
    );
  }

  /* ---------- Resultado: revisar, ajustar y guardar en la carta ---------- */
  const hero = (
    <div className={`res-foto${foto ? '' : ' sinfoto'}`}>
      {foto && <img src={foto.preview} alt="Foto de la comida" />}
      <span key={resultado?.plato ?? 'sello'} className="sello pop" aria-label={`${fmt(total.kcal)} kcal`}>
        <b className="num">{fmt(total.kcal)}</b><small>kcal</small>
      </span>
    </div>
  );
  const confianzaTxt = resultado
    ? [...(resultado.supuestos ?? []).slice(0, 2), `Confianza de la IA: ${fmt(resultado.confianza * 100)} %.`].join(' ')
    : null;

  return (
    <>
      <Modal title={inicial?.titulo ?? 'Resultado'} hero={hero} className="hoja-resultado" onClose={() => onClose(false)} footer={
        <button className="btn primary big block" disabled={ocupado} onClick={guardar}>
          {estado === 'guardando' ? <><Spinner /> Guardando…</> : <>{editar ? 'Guardar cambios' : 'Guardar en la carta'} · <span className="num">{fmt(total.kcal)} kcal</span></>}
        </button>
      }>
        <div className="res-cuerpo">
          <input className="nombre-in" value={nombre} onChange={(e) => setNombre(e.target.value)} aria-label="Nombre del plato" placeholder="Nombre del plato" />
          <span className="lbl">Momento</span>
          {chipsMomento}
          {resultado && (
            <>
              <span className="lbl">¿Cómo se preparó?</span>
              <div className="chips fila-chips prep" role="radiogroup" aria-label="Preparación">
                {PREPARACION.map((x) => (
                  <button key={x.id} role="radio" aria-checked={prep === x.id} className={`chip${prep === x.id ? ' on' : ''}`} onClick={() => cambiarPrep(x.id)}>{x.label}</button>
                ))}
              </div>
            </>
          )}
          <span className="lbl">{aMano ? 'Ingredientes (valores a mano)' : 'Ingredientes (ajuste la porción si no calza)'}</span>

          {!aMano && (
            <div className="its">
              {items.map((it, i) => {
                const g = n(it.gramos);
                return (
                  <div className="it" key={i}>
                    <div className="t">
                      <b>{it.nombre || 'Alimento'}</b>
                      <small>{fmt(n(it.proteina_g))} g prot.{it.cantidad && !/^[\d.,]+\s*g$/.test(String(it.cantidad).trim()) ? ` · ${it.cantidad}` : ''}</small>
                    </div>
                    <div className="paso-n">
                      <button onClick={() => moverItem(i, -1)} aria-label={`Menos ${it.nombre}`}><Icon name="menos" size={16} stroke={2.4} /></button>
                      <span className="num">{g > 0 ? `${fmt(g)} g` : `×${fracc(it._f ?? 1)}`}</span>
                      <button onClick={() => moverItem(i, 1)} aria-label={`Más ${it.nombre}`}><Icon name="mas" size={16} stroke={2.4} /></button>
                    </div>
                    <span className="kc num">{fmt(n(it.kcal))}</span>
                  </div>
                );
              })}
            </div>
          )}

          {aMano && (
            <div className="stack" style={{ gap: 8, marginTop: 10 }}>
              {items.map((it, i) => (
                <div className="item-card" key={i}>
                  <div className="item-name">
                    <input value={it.nombre} placeholder="Alimento" aria-label="Alimento" onChange={(e) => editarItem(i, 'nombre', e.target.value)} />
                    <button className="icon-btn" aria-label="Quitar alimento" onClick={() => setItems((p) => p.filter((_, j) => j !== i))}><Icon name="x" size={18} /></button>
                  </div>
                  <div className="item-nums">
                    <label>kcal<input inputMode="decimal" value={it.kcal} onChange={(e) => editarItem(i, 'kcal', e.target.value)} onFocus={(e) => e.target.select()} /></label>
                    <label>Prot. g<input inputMode="decimal" value={it.proteina_g} onChange={(e) => editarItem(i, 'proteina_g', e.target.value)} onFocus={(e) => e.target.select()} /></label>
                    <label>Carb. g<input inputMode="decimal" value={it.carbohidratos_g} onChange={(e) => editarItem(i, 'carbohidratos_g', e.target.value)} onFocus={(e) => e.target.select()} /></label>
                    <label>Grasa g<input inputMode="decimal" value={it.grasas_g} onChange={(e) => editarItem(i, 'grasas_g', e.target.value)} onFocus={(e) => e.target.select()} /></label>
                  </div>
                </div>
              ))}
              <button className="btn small" onClick={() => setItems((p) => [...p, itemVacio()])}><Icon name="mas" size={18} /> Agregar alimento</button>
            </div>
          )}
          <button className="link-mini" onClick={() => setAMano((x) => !x)}>
            {aMano ? 'Listo, volver a las porciones' : 'Corregir los valores a mano'}
          </button>

          <div className="totales">
            <span>Proteína <b className="num">{fmt(total.p)} g</b></span>
            <span>Carbos <b className="num">{fmt(total.c)} g</b></span>
            <span>Grasas <b className="num">{fmt(total.g)} g</b></span>
          </div>

          {confianzaTxt && (
            <div className="confianza"><Icon name="alerta" size={20} /><span>{confianzaTxt}</span></div>
          )}

          {resultado && (resultado.preguntas?.length > 0 || verDetalle) ? (
            <div className="detalle-ia stack" style={{ gap: 8 }}>
              {resultado.preguntas?.length > 0 && (
                <>
                  <b>Para mejorar la precisión:</b>
                  <ul>{resultado.preguntas.map((q) => <li key={q}>{q}</li>)}</ul>
                </>
              )}
              <textarea className="txt" value={respuestas} onChange={(e) => setRespuestas(e.target.value)} placeholder="Escriba aquí el detalle: gramos, marca, cómo se preparó" />
              <button className="btn" disabled={ocupado || !respuestas.trim()} onClick={() => analizar({ conRespuestas: true })}>Volver a calcular</button>
            </div>
          ) : resultado && (
            <button className="link-mini" onClick={() => setVerDetalle(true)}>¿Algo no calza? Agregue un detalle y recalcule</button>
          )}

          <ErrorBox>{error}</ErrorBox>

          <label className="check">
            <input type="checkbox" checked={guardarFav} onChange={(e) => setGuardarFav(e.target.checked)} />
            <span>Guardar en frecuentes{foto ? ' (con su foto)' : ''}</span>
          </label>
          {bloqueCompartir}
          {editar && <button className="btn peligro block" disabled={ocupado} onClick={eliminar}>Eliminar comida</button>}
        </div>
        {inputs}
      </Modal>
      {espera}
    </>
  );
}
