import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { TIPOS_COMIDA } from '../lib/calc.js';
import { fmt } from '../lib/format.js';
import { useData } from '../data.jsx';
import { buscarChilena, sinTildes } from '../lib/alimentosCL.js';
import { buscarProductosTexto } from '../lib/openfoodfacts.js';
import { MOMENTOS, aHHMM, momentoPorHora, sumarUso, usosDe } from '../lib/preferencias.js';
import { useFotos } from '../lib/useFotos.js';
import { ilustracion } from '../lib/ilustraciones.js';
import { ErrorBox, Icon, Modal, useToast } from './ui.jsx';
import { vibrar } from '../lib/tacto.js';

const labelDe = (id) => TIPOS_COMIDA.find((t) => t.id === id)?.label ?? id;
const r1 = (x) => Math.round(x * 10) / 10;

/**
 * Comidas frecuentes con buscador. Al escribir 2 letras o más también busca en la tabla
 * chilena de Comidia y en Open Food Facts (productos envasados).
 * El + agrega con un toque y la hoja sigue abierta para agregar más.
 */
export default function Frecuentes({ fecha, onClose, abrir, tipoInicial }) {
  const { favorites, userId, reload } = useData();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [filtro, setFiltro] = useState('todas');
  const porHora = momentoPorHora();
  const [destino, setDestino] = useState(tipoInicial ?? porHora);
  const [hechos, setHechos] = useState(new Set());
  const [off, setOff] = useState({ q: '', estado: 'nada', lista: [] }); // nada | buscando | listo | error
  const [porcion, setPorcion] = useState(null);
  const [error, setError] = useState(null);
  const fotos = useFotos(favorites.map((f) => f.photo_path));
  const qLimpio = q.trim();
  const buscando = qLimpio.length >= 2;

  const lista = useMemo(() => {
    const n = sinTildes(qLimpio);
    return favorites
      .filter((f) => (filtro === 'todas' || f.meal_type === filtro) && (!n || sinTildes(`${f.name} ${labelDe(f.meal_type)}`).includes(n)))
      .sort((a, b) => (b.meal_type === destino) - (a.meal_type === destino) || usosDe(b) - usosDe(a) || a.name.localeCompare(b.name));
  }, [favorites, filtro, qLimpio, destino]);

  const chilenos = useMemo(() => (buscando ? buscarChilena(qLimpio) : []), [buscando, qLimpio]);

  // Open Food Facts, con una pausa para no consultar en cada letra.
  const vigente = useRef('');
  useEffect(() => {
    if (!buscando) return undefined;
    vigente.current = qLimpio;
    setOff({ q: qLimpio, estado: 'buscando', lista: [] });
    const t = setTimeout(async () => {
      try {
        const r = await buscarProductosTexto(qLimpio);
        if (vigente.current === qLimpio) setOff({ q: qLimpio, estado: 'listo', lista: r });
      } catch {
        if (vigente.current === qLimpio) setOff({ q: qLimpio, estado: 'error', lista: [] });
      }
    }, 450);
    return () => clearTimeout(t);
  }, [buscando, qLimpio]);

  async function agregarFrecuente(f) {
    setError(null);
    const { data, error: e } = await supabase.from('meals').insert({
      user_id: userId, log_date: fecha, meal_type: destino, description: f.name,
      kcal: f.kcal, protein_g: f.protein_g, carbs_g: f.carbs_g, fat_g: f.fat_g, items: f.items, source: 'favorita',
    }).select('id').single();
    if (e) return setError(e.message);
    vibrar('ok');
    await sumarUso(f, 1);
    setHechos((p) => new Set(p).add(f.id));
    toast(`${f.name} en ${labelDe(destino).toLowerCase()}: ${fmt(f.kcal)} kcal`, 'ok', async () => {
      await supabase.from('meals').delete().eq('id', data.id);
      await sumarUso({ ...f, usos: typeof f.usos === 'number' ? f.usos + 1 : undefined }, -1);
      setHechos((p) => { const s = new Set(p); s.delete(f.id); return s; });
      reload();
    });
    reload();
  }

  const siguienteDestino = () => setDestino(MOMENTOS[(MOMENTOS.indexOf(destino) + 1) % MOMENTOS.length] ?? 'desayuno');
  const ahora = new Date();

  let ultimoGrupo = '';
  const filas = lista.map((f) => {
    const grupo = filtro === 'todas' && !qLimpio ? (f.meal_type === destino ? `Para ${labelDe(destino).toLowerCase()}` : 'Otras, por uso') : '';
    const cab = grupo && grupo !== ultimoGrupo;
    if (grupo) ultimoGrupo = grupo;
    const usos = usosDe(f);
    const hecho = hechos.has(f.id);
    return (
      <div key={f.id}>
        {cab && <div className="frec-grupo">{grupo}</div>}
        <div className="frec-fila">
          <Miniatura foto={f.photo_path && fotos[f.photo_path]} nombre={f.name} tipo={f.meal_type} />
          <span className="t">
            <b>{f.name}</b>
            <small className="uso">{labelDe(f.meal_type)}{usos ? ` · ${usos} ${usos === 1 ? 'vez' : 'veces'}` : ''}</small>
          </span>
          <span className="k"><b className="num">{fmt(f.kcal)}</b><small className="num">{fmt(f.protein_g)} g prot.</small></span>
          <button className={`mas-redondo${hecho ? ' hecho' : ''}`} onClick={() => agregarFrecuente(f)}
            aria-label={`Agregar ${f.name} a ${labelDe(destino)}`}>
            <Icon name={hecho ? 'check' : 'mas'} size={20} stroke={2.4} />
          </button>
        </div>
      </div>
    );
  });

  const otraForma = (
    <div className="frec-vacio">
      <span>{buscando && !lista.length && !chilenos.length && off.estado === 'listo' && !off.lista.length
        ? <><b>No encontramos «{qLimpio}».</b> Regístrelo de otra forma.</>
        : '¿No está? Regístrelo de otra forma.'}</span>
      <div className="dos-btn">
        <button className="btn" onClick={() => abrir('comida', { tipo: destino })}><Icon name="camara" size={20} /> Fotografiar</button>
        <button className="btn" onClick={() => abrir('texto', { tipo: destino, descripcion: qLimpio })}><Icon name="editar" size={20} /> Escribir</button>
      </div>
    </div>
  );

  return (
    <>
    <Modal title="Frecuentes" onClose={onClose}>
      <div className="stack frecuentes">
        <label className="buscador">
          <Icon name="buscar" size={20} />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off"
            placeholder="Buscar: marraqueta, pollo, yogur Soprole…" aria-label="Buscar comida o alimento" />
        </label>
        <div className="chips scroll filtros" role="radiogroup" aria-label="Filtrar por comida">
          {['todas', ...MOMENTOS].map((m) => (
            <button key={m} role="radio" aria-checked={filtro === m} className={`chip${filtro === m ? ' on' : ''}`} onClick={() => setFiltro(m)}>
              {m === 'todas' ? 'Todas' : labelDe(m)}
            </button>
          ))}
        </div>
        <div className="destino">
          Se agrega a
          <button className="chip mini on" onClick={siguienteDestino} aria-label={`Cambiar comida de destino; ahora ${labelDe(destino)}`}>
            {labelDe(destino)} <Icon name="deshacer" size={14} />
          </button>
          <span className="muted">{destino === porHora ? `· por la hora (${aHHMM(ahora.getHours() * 60 + ahora.getMinutes())})` : '· elegido por usted'}</span>
        </div>
        <ErrorBox>{error}</ErrorBox>

        {(lista.length > 0 || !buscando) && (
          <div className="frec-lista">
            {buscando && lista.length > 0 && <div className="frec-grupo">Sus frecuentes</div>}
            {filas}
            {!favorites.length && !buscando && (
              <p className="muted frec-nota">Aún no tiene comidas frecuentes. Al guardar una comida, marque «Guardar como comida frecuente». Mientras, busque un alimento arriba.</p>
            )}
            {favorites.length > 0 && !lista.length && !buscando && <p className="muted frec-nota">No hay frecuentes en esta comida.</p>}
          </div>
        )}

        {buscando && (
          <>
            {chilenos.length > 0 && (
              <div className="frec-lista">
                <div className="frec-grupo">Alimentos chilenos</div>
                {chilenos.map((a) => <FilaAlimento key={a.nombre} a={a} onElegir={() => setPorcion(a)} />)}
                <p className="off-msg fuente">Valores aproximados de la tabla chilena de Comidia.</p>
              </div>
            )}
            <div className="frec-lista">
              <div className="frec-grupo">Productos envasados</div>
              {off.estado === 'buscando' && <p className="off-msg">Buscando en Open Food Facts…</p>}
              {off.estado === 'error' && <p className="off-msg">Sin conexión con la base de productos. La tabla chilena y sus frecuentes siguen funcionando.</p>}
              {off.estado === 'listo' && !off.lista.length && <p className="off-msg">No hay productos envasados con ese nombre.</p>}
              {off.estado === 'listo' && off.lista.map((a, i) => <FilaAlimento key={`${a.codigo}-${i}`} a={a} onElegir={() => setPorcion(a)} />)}
              {off.estado === 'listo' && off.lista.length > 0 && <p className="off-msg fuente">Datos de Open Food Facts, aportados por la comunidad. Revise la etiqueta si algo no calza.</p>}
            </div>
          </>
        )}
        {(buscando || !favorites.length) && otraForma}
      </div>
    </Modal>
    {porcion && (
      <Porcion alimento={porcion} fecha={fecha} tipo={destino} onClose={() => setPorcion(null)} />
    )}
    </>
  );
}

const COLOR_MOMENTO = { desayuno: 'm1', almuerzo: 'm2', once: 'm3', cena: 'm4' };
export function Miniatura({ foto, nombre, tipo }) {
  if (foto) return <img className="thumb foto" src={foto} alt="" />;
  const ilus = ilustracion(nombre);
  if (ilus) return <span className={`thumb ilus ${COLOR_MOMENTO[tipo] ?? 'm1'}`} aria-hidden="true"><img src={ilus} alt="" /></span>;
  return <span className={`thumb inicial ${COLOR_MOMENTO[tipo] ?? 'm1'}`} aria-hidden="true">{(nombre ?? '?').trim()[0]?.toUpperCase()}</span>;
}

function FilaAlimento({ a, onElegir }) {
  const m = a.medidas[0];
  const g = m ? m[1] : 100;
  const desc = m ? `1 ${m[0]} · ${fmt(m[1])} ${a.u}` : `100 ${a.u}`;
  return (
    <div className="frec-fila">
      <Miniatura nombre={a.nombre} tipo="almuerzo" />
      <span className="t"><b>{a.nombre}</b><small>{a.marca ? `${a.marca} · ` : ''}{desc}</small></span>
      <span className="k"><b className="num">{fmt(Math.round((a.kcal * g) / 100))}</b><small className="num">{fmt((a.p * g) / 100)} g prot.</small></span>
      <button className="mas-redondo" onClick={onElegir} aria-label={`Elegir cantidad de ${a.nombre}`}><Icon name="mas" size={20} stroke={2.4} /></button>
    </div>
  );
}

const plural = (nom) => nom.split(' ').map((w, i) => (i ? w : /ón$/.test(w) ? `${w.slice(0, -2)}ones` : /[aeiou]$/.test(w) ? `${w}s` : `${w}es`)).join(' ');
const mitad = (c) => (c % 1 === 0.5 ? (c === 0.5 ? '½' : `${Math.floor(c)}½`) : fmt(c));

/** Cantidad de un alimento: medidas caseras (unidad, taza, cucharada…) o gramos. */
export function Porcion({ alimento: a, fecha, tipo: tipoInicial, onClose, onAgregado, conFrecuente = false }) {
  const { userId, reload } = useData();
  const toast = useToast();
  const medidas = useMemo(() => [...a.medidas, [a.u, 1]], [a]);
  const [mi, setMi] = useState(0);
  const [cant, setCant] = useState(medidas.length === 1 ? 100 : 1);
  const [tipo, setTipo] = useState(tipoInicial);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState(null);
  const [guardarFav, setGuardarFav] = useState(false);
  const [nom, gr] = medidas[mi];
  const esBase = nom === a.u;
  const paso = esBase ? 10 : 0.5;
  const g = cant * gr;
  const f = g / 100;
  const kcal = Math.round(a.kcal * f);

  function cambiarMedida(i) {
    const nuevoGr = medidas[i][1];
    setMi(i);
    setCant(medidas[i][0] === a.u ? Math.max(10, Math.round(g / 10) * 10) : Math.max(0.5, Math.round((g / nuevoGr) * 2) / 2));
  }

  const textoCant = esBase ? `${fmt(g)} ${a.u}` : `${mitad(cant)} ${cant > 1 && !/^½/.test(nom) ? plural(nom) : nom} (${fmt(g)} ${a.u})`;

  async function agregar() {
    setOcupado(true);
    setError(null);
    const fila = {
      user_id: userId, log_date: fecha, meal_type: tipo,
      description: a.marca ? `${a.nombre} (${a.marca})` : a.nombre,
      kcal, protein_g: r1(a.p * f), carbs_g: r1(a.c * f), fat_g: r1(a.g * f),
      items: [{ nombre: a.nombre, cantidad: textoCant, gramos: Math.round(g), kcal, proteina_g: r1(a.p * f), carbohidratos_g: r1(a.c * f), grasas_g: r1(a.g * f), fuente: a.fuente }],
      source: 'manual',
    };
    const { data, error: e } = await supabase.from('meals').insert(fila).select('id').single();
    if (!e && guardarFav) {
      await supabase.from('favorite_meals').insert({
        user_id: userId, name: `${fila.description}, ${textoCant}`, meal_type: tipo, kcal: fila.kcal,
        protein_g: fila.protein_g, carbs_g: fila.carbs_g, fat_g: fila.fat_g, items: fila.items,
      });
    }
    setOcupado(false);
    if (e) return setError(e.message);
    vibrar('ok');
    toast(`${a.nombre} en ${labelDe(tipo).toLowerCase()}: ${fmt(kcal)} kcal`, 'ok', async () => {
      await supabase.from('meals').delete().eq('id', data.id);
      reload();
    });
    reload();
    (onAgregado ?? onClose)();
  }

  return (
    <Modal title={a.nombre} onClose={onClose} footer={
      <button className="btn primary big block" disabled={ocupado || g <= 0} onClick={agregar}>
        Agregar a {labelDe(tipo).toLowerCase()} · <span className="num">{fmt(kcal)} kcal</span>
      </button>
    }>
      <div className="stack porcion">
        {a.imagen && <img className="por-img" src={a.imagen} alt="" />}
        <p className="por-fuente">{a.marca ? `${a.marca} · ` : ''}{a.fuente} · {fmt(a.kcal)} kcal por 100 {a.u}</p>
        <span className="lbl">Medida</span>
        <div className="chips">
          {medidas.map(([n, gm], i) => (
            <button key={n} className={`chip${i === mi ? ' on' : ''}`} aria-pressed={i === mi} onClick={() => cambiarMedida(i)}>
              {n === a.u ? (a.u === 'ml' ? 'Mililitros' : 'Gramos') : `${n.charAt(0).toUpperCase()}${n.slice(1)} · ${fmt(gm)} ${a.u}`}
            </button>
          ))}
        </div>
        <div className="contador grande-c">
          <button onClick={() => setCant((c) => Math.max(paso, +(c - paso).toFixed(1)))} aria-label="Menos"><Icon name="menos" /></button>
          <b className="num">{esBase ? fmt(cant) : mitad(cant)}</b>
          <span>{esBase ? a.u : cant > 1 && !/^½/.test(nom) ? plural(nom) : nom}</span>
          <button onClick={() => setCant((c) => +(c + paso).toFixed(1))} aria-label="Más"><Icon name="mas" /></button>
        </div>
        <div className="por-tot"><b className="num">{fmt(kcal)}</b><span>kcal</span></div>
        <p className="por-det num">{fmt(g)} {a.u} · {fmt(a.p * f, 1)} g prot. · {fmt(a.c * f)} g carb. · {fmt(a.g * f)} g grasa</p>
        <span className="lbl">Comida</span>
        <div className="chips">
          {TIPOS_COMIDA.map((t) => (
            <button key={t.id} className={`chip${tipo === t.id ? ' on' : ''}`} aria-pressed={tipo === t.id} onClick={() => setTipo(t.id)}>{t.label}</button>
          ))}
        </div>
        {conFrecuente && (
          <label className="check">
            <input type="checkbox" checked={guardarFav} onChange={(e) => setGuardarFav(e.target.checked)} />
            <span>Guardar como comida frecuente</span>
          </label>
        )}
        <ErrorBox>{error}</ErrorBox>
      </div>
    </Modal>
  );
}
