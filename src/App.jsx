import { useEffect, useState } from 'react';
import { configOk, supabase } from './lib/supabase.js';
import { todayISO } from './lib/dates.js';

// Antes de iniciar sesión se usa el último diseño elegido en este teléfono.
aplicarTema(temaLocal());
import { DataProvider, useData } from './data.jsx';
import { vibrar } from './lib/tacto.js';
import Auth, { NuevaClave } from './pages/Auth.jsx';
import Today from './pages/Today.jsx';
import CalendarPage from './pages/CalendarPage.jsx';
import Progress from './pages/Progress.jsx';
import Settings from './pages/Settings.jsx';
import Ranking from './pages/Ranking.jsx';
import MealForm, { desdeComida } from './components/MealForm.jsx';
import { SocialProvider, useSocial } from './social.jsx';
import { Paywall } from './components/Suscripcion.jsx';
import { AmigosSheet } from './components/Amigos.jsx';
import QuickActions from './components/QuickActions.jsx';
import BarcodeScanner from './components/BarcodeScanner.jsx';
import Suggestions from './components/Suggestions.jsx';
import CopyDay from './components/CopyDay.jsx';
import { ExerciseForm, ProfileForm, WeightForm } from './components/forms.jsx';
import Frecuentes from './components/Frecuentes.jsx';
import Voz from './components/Voz.jsx';
import { ElegirDiseno } from './components/Diseno.jsx';
import { aplicarTema, guardarTema, temaDePerfil, temaLocal } from './lib/preferencias.js';
import { DIAS_CORTOS, addDays, fromISO, startOfWeek } from './lib/dates.js';
import { ErrorBox, Icon, Logo, ToastProvider, useToast } from './components/ui.jsx';

// Enlace de invitación (?invita=CODIGO): se guarda para usarlo al crear la cuenta.
if (typeof window !== 'undefined') {
  const codigo = new URLSearchParams(window.location.search).get('invita');
  if (codigo) {
    try { localStorage.setItem('comidia_invita', codigo.trim().toUpperCase()); } catch { /* sin almacenamiento */ }
    const u = new URL(window.location.href);
    u.searchParams.delete('invita');
    window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
  }
}

export default function App() {
  const [session, setSession] = useState(undefined);
  const [recuperando, setRecuperando] = useState(false);

  useEffect(() => {
    if (!configOk) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((evento, s) => {
      if (evento === 'PASSWORD_RECOVERY') setRecuperando(true);
      setSession(s);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  let contenido;
  if (!configOk) {
    contenido = (
      <div className="center-page">
        <div className="card auth stack">
          <h1>Falta configuración</h1>
          <p>Defina <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_KEY</code> en el archivo <code>.env</code> o en las variables de entorno de Netlify. Vea el README.</p>
        </div>
      </div>
    );
  } else if (session === undefined) {
    contenido = <Cargando texto="Abriendo Comidia…" />;
  } else if (!session) {
    contenido = <Auth />;
  } else if (recuperando) {
    contenido = <NuevaClave onDone={() => setRecuperando(false)} />;
  } else {
    contenido = (
      <DataProvider key={session.user.id} userId={session.user.id}>
        <SocialProvider>
          <Shell email={session.user.email} />
        </SocialProvider>
      </DataProvider>
    );
  }
  return <ToastProvider>{contenido}</ToastProvider>;
}

function Cargando({ texto }) {
  return (
    <div className="center-page">
      <div className="stack" style={{ alignItems: 'center' }}>
        <Logo alto={44} className="logo-cargando" />
        <p className="muted">{texto}</p>
      </div>
    </div>
  );
}

const TABS = [
  { id: 'hoy', label: 'Hoy', icon: 'hoy' },
  { id: 'calendario', label: 'Mes', icon: 'calendario' },
  { id: 'ranking', label: 'Ranking', icon: 'trofeo' },
  { id: 'progreso', label: 'Peso', icon: 'progreso' },
];

function Shell({ email }) {
  const { loading, error, profile, weights, metas, sinConexion } = useData();
  const { sus, solicitudes, cargarRecibidas, sincronizar } = useSocial();
  const toast = useToast();
  const [tab, setTab] = useState('hoy');
  const [desde, setDesde] = useState('hoy'); // pestaña anterior, para volver desde Ajustes
  const [fecha, setFecha] = useState(todayISO());
  // { id: menu | comida | texto | codigo | sugerir | favoritas | ejercicio | peso, datos }
  const [accion, setAccion] = useState(null);
  const [tema, setTema] = useState(() => temaDePerfil(profile));
  const [posRanking, setPosRanking] = useState(null);

  // Diseño: el del perfil; si solo está en este teléfono, se sube al perfil.
  useEffect(() => {
    if (!profile) return;
    const t = temaDePerfil(profile);
    setTema(t);
    if (t) aplicarTema(t);
    if (t && profile.tema !== t && 'tema' in profile) guardarTema(profile.user_id, t);
  }, [profile]);

  // Posición en el ranking del mes, para la pestaña.
  useEffect(() => {
    if (!profile) return;
    supabase.rpc('ranking_mes').then(({ data }) => setPosRanking(data?.find((x) => x.es_yo)?.posicion ?? null));
  }, [profile]);

  // Vuelta desde Flow (?suscripcion=ok|cancelado|error).
  useEffect(() => {
    const u = new URL(window.location.href);
    const r = u.searchParams.get('suscripcion');
    if (!r) return;
    u.searchParams.delete('suscripcion');
    window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
    if (r === 'ok') {
      toast('¡Listo! Su pago quedó registrado.');
      sincronizar();
    } else if (r === 'pendiente') {
      toast('Su pago está en proceso. Se activará apenas Flow lo confirme.');
      sincronizar();
    } else if (r === 'cancelado') {
      toast('El pago no se completó. Puede intentarlo de nuevo.', 'error');
    } else {
      toast('Hubo un problema con el pago. Intente de nuevo en Ajustes.', 'error');
    }
  }, [toast, sincronizar]);

  if (loading) return <Esqueleto />;
  if (error && !profile) {
    return (
      <div className="center-page">
        <div className="card auth stack">
          <h1>No se pudieron cargar los datos</h1>
          <ErrorBox>{error}</ErrorBox>
          <p className="muted">Revise su conexión e intente de nuevo. Si el problema sigue, verifique que la base de datos esté configurada (ver README).</p>
          <button className="btn primary block" onClick={() => window.location.reload()}>Reintentar</button>
        </div>
      </div>
    );
  }
  if (!profile || !weights.length || !metas) {
    return (
      <div className="app solo page">
        <div className="stack">
          <div className="brand"><Logo alto={40} /><h1 className="welcome-title">Bienvenido</h1></div>
          <p className="muted">Con estos datos calculamos su gasto diario y su meta de calorías y proteína. Puede cambiarlos cuando quiera.</p>
          <section className="card">
            <ProfileForm inicial={profile} conPeso textoBoton="Comenzar" />
          </section>
        </div>
      </div>
    );
  }

  if (sus && !sus.acceso) return <Paywall />;
  if (!tema) return <ElegirDiseno actual={null} onElegido={setTema} />;

  const irA = (id) => {
    if (id !== tab) vibrar('toque');
    if (id !== tab) setDesde(tab);
    setTab(id);
    window.scrollTo({ top: 0 });
  };
  const abrirDia = (iso) => {
    setFecha(iso);
    irA('hoy');
  };
  // Se registra en el día que se está viendo en "Hoy"; desde otras pestañas, en el día de hoy.
  const fechaRegistro = tab === 'hoy' ? fecha : todayISO();
  const cerrar = () => setAccion(null);
  const abrir = (id, datos) => setAccion({ id, datos });
  const a = accion?.id;
  // Posición del indicador: las pestañas ocupan las columnas 0, 1, 3 y 4 (la 2 es el botón +).
  const posTab = { hoy: 0, calendario: 1, ranking: 3, progreso: 4 }[tab] ?? -1;

  return (
    <>
      {sinConexion && <div className="aviso-offline" role="status">Sin conexión · mostrando lo último guardado en este teléfono</div>}
      <main className="app">
        <div className="page" key={tab}>
          {tab === 'hoy' && <Today fecha={fecha} setFecha={setFecha} abrir={abrir} irAProgreso={() => irA('progreso')} irAAjustes={() => irA('ajustes')} />}
          {tab === 'calendario' && <CalendarPage abrirDia={abrirDia} />}
          {tab === 'ranking' && <Ranking abrir={abrir} />}
          {tab === 'progreso' && <Progress abrir={abrir} irAAjustes={() => irA('ajustes')} />}
          {tab === 'ajustes' && <Settings email={email} tema={tema} setTema={setTema} volver={() => irA(desde === 'ajustes' ? 'hoy' : desde)} />}
        </div>
      </main>

      <nav className="tabbar" aria-label="Secciones">
        <div className="tabbar-inner">
          <span className={`tab-indicador${posTab < 0 ? ' oculto' : ''}`} style={{ '--i': Math.max(posTab, 0) }} aria-hidden="true" />
          {TABS.slice(0, 2).map((t) => <Tab key={t.id} t={t} on={tab === t.id} onClick={() => irA(t.id)} pos={posRanking} />)}
          <div className="fab-wrap">
            <button className="fab" aria-label="Registrar" aria-expanded={a === 'menu'} onClick={() => { vibrar('toque'); abrir('menu'); }}>
              <Icon name="mas" stroke={3} />
            </button>
          </div>
          {TABS.slice(2).map((t) => <Tab key={t.id} t={t} on={tab === t.id} pos={posRanking} aviso={t.id === 'ranking' && solicitudes.length > 0} onClick={() => irA(t.id)} />)}
        </div>
      </nav>

      {a === 'menu' && <QuickActions fecha={fechaRegistro} onClose={cerrar} abrir={abrir} tipo={accion.datos?.tipo} />}
      {a === 'comida' && (
        <MealForm key={accion.datos?.editar?.id ?? 'foto'} fecha={accion.datos?.editar?.log_date ?? fechaRegistro} onClose={cerrar}
          inicial={accion.datos?.inicial} editar={accion.datos?.editar} tipoInicial={accion.datos?.tipo} />
      )}
      {a === 'compartida' && (
        <MealForm key={`compartida-${accion.datos.id}`} fecha={accion.datos.log_date}
          inicial={{ ...desdeComida(accion.datos), titulo: `Comida de ${accion.datos.de_nombre.split(' ')[0]}`, compartida: true }}
          onClose={async (ok) => {
            if (ok) {
              await supabase.from('comidas_compartidas').update({ estado: 'aceptada', respondida_at: new Date().toISOString() }).eq('id', accion.datos.id);
              cargarRecibidas();
            }
            cerrar();
          }} />
      )}
      {a === 'amigos' && <AmigosSheet onClose={cerrar} />}
      {a === 'copiar' && <CopyDay fecha={fechaRegistro} onClose={cerrar} />}
      {a === 'texto' && (
        <MealForm key={`texto-${accion.datos?.descripcion ?? ''}`} modo="texto" fecha={fechaRegistro} onClose={cerrar}
          tipoInicial={accion.datos?.tipo} descripcionInicial={accion.datos?.descripcion} autoAnalizar={accion.datos?.auto} />
      )}
      {a === 'voz' && <Voz onClose={cerrar} abrir={abrir} tipoInicial={accion.datos?.tipo} />}
      {a === 'codigo' && <BarcodeScanner fecha={fechaRegistro} onClose={cerrar} abrir={abrir} />}
      {a === 'sugerir' && <Suggestions fecha={fechaRegistro} onClose={cerrar} abrir={abrir} />}
      {a === 'favoritas' && <Frecuentes fecha={fechaRegistro} onClose={cerrar} abrir={abrir} tipoInicial={accion.datos?.tipo} />}
      {a === 'ejercicio' && (
        <ExerciseForm key={accion.datos?.existente?.id ?? 'nuevo'} fecha={fechaRegistro} onClose={cerrar} existente={accion.datos?.existente} />
      )}
      {a === 'peso' && <WeightForm fecha={fechaRegistro} onClose={cerrar} />}
    </>
  );
}

function Tab({ t, on, onClick, aviso, pos }) {
  return (
    <button className={`tab${on ? ' on' : ''}`} onClick={onClick} aria-current={on ? 'page' : undefined}
      aria-label={aviso ? `${t.label}, solicitud de amistad pendiente` : undefined}>
      <span className="tab-ico">
        <Glifo id={t.id} pos={pos} />
        {aviso && <i className="tab-aviso" aria-hidden="true" />}
      </span>
      <span className="tl">{t.label}</span>
    </button>
  );
}

/** Cada pestaña muestra un dato real en vez de un ícono genérico. */
function Glifo({ id, pos }) {
  const { ctx, metas, cerrados, weights, estadoDe } = useData();
  const hoy = todayISO();
  if (id === 'hoy') {
    const d = fromISO(hoy);
    return <span className="gl gl-hoy" aria-hidden="true"><small>{DIAS_CORTOS[(d.getDay() + 6) % 7].toLowerCase()}</small><b className="num">{d.getDate()}</b></span>;
  }
  if (id === 'calendario') {
    const lunes = startOfWeek(hoy);
    return (
      <span className="gl gl-mes" aria-hidden="true">
        {DIAS_CORTOS.map((_, i) => {
          const iso = addDays(lunes, i);
          const kcal = ctx.intakeByDate.get(iso)?.kcal ?? 0;
          let c = 'nada';
          if (iso > hoy) c = 'fut';
          else if (kcal && (iso !== hoy || cerrados.has(iso))) {
            const e = estadoDe(iso, kcal);
            c = e === 'ok' ? 'ok' : e === 'leve' ? 'leve' : 'exceso';
          }
          return <i key={iso} className={c} />;
        })}
      </span>
    );
  }
  if (id === 'ranking') {
    if (!pos) return <span className="gl gl-ico" aria-hidden="true"><Icon name="trofeo" size={18} /></span>;
    return <span className="gl gl-rank" aria-hidden="true"><b className="num">{pos}</b><small>°</small></span>;
  }
  // Progreso: los últimos pesajes como una línea.
  const ult = weights.slice(-8).map((w) => Number(w.weight_kg));
  if (ult.length < 2) return <span className="gl gl-ico" aria-hidden="true"><Icon name="progreso" size={18} /></span>;
  const min = Math.min(...ult);
  const max = Math.max(...ult);
  const pts = ult.map((v, i) => [1 + (i / (ult.length - 1)) * 31, max === min ? 8 : 2 + ((max - v) / (max - min)) * 12]);
  const [ux, uy] = pts[pts.length - 1];
  return (
    <span className="gl gl-prog" aria-hidden="true">
      <svg viewBox="-2 -1 38 18"><polyline points={pts.map((p) => p.map((x) => x.toFixed(1)).join(',')).join(' ')} /><circle cx={ux} cy={uy} r="2.2" /></svg>
    </span>
  );
}

/** Mientras cargan los datos: la forma de Hoy en gris, como en el rediseño. */
function Esqueleto() {
  return (
    <div className="esqueleto" role="status" aria-label="Cargando sus datos">
      <i style={{ width: '46%', height: 46 }} />
      <i style={{ width: '62%', height: 18, marginTop: 10 }} />
      <i style={{ height: 64, marginTop: 18, borderRadius: 999 }} />
      <i style={{ height: 300, marginTop: 12, borderRadius: 34 }} />
      <i style={{ height: 240, marginTop: 12, borderRadius: 34 }} />
    </div>
  );
}
