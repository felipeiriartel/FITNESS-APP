// Preferencias del rediseño: diseño elegido, horarios de comida, días cerrados y usos de frecuentes.
// Se guardan en Supabase (migración 009). Si la base todavía no tiene esas columnas,
// se guardan en este teléfono para que la app funcione igual.
import { supabase } from './supabase.js';

export const TEMAS = {
  pasteleria: { label: 'Pastelería', detalle: 'Claro, con bloques de color y letra redonda en negrita', themeColor: '#eef0ea' },
  amarillo: { label: 'Amarillo y negro', detalle: 'Oscuro, un solo color de acción y letra más formal', themeColor: '#0d0d0d' },
};
export const TEMA_POR_DEFECTO = 'pasteleria';

const leer = (k, def) => {
  try {
    const v = localStorage.getItem(k);
    return v == null ? def : JSON.parse(v);
  } catch {
    return def;
  }
};
const escribir = (k, v) => {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ }
};

/* ---------------- Tema ---------------- */
const CLAVE_TEMA = 'comidia_tema';
export const temaLocal = () => {
  const t = leer(CLAVE_TEMA, null);
  return TEMAS[t] ? t : null;
};

/** Aplica el tema en la página (antes de iniciar sesión se usa el último elegido en este teléfono). */
export function aplicarTema(tema) {
  const t = TEMAS[tema] ? tema : TEMA_POR_DEFECTO;
  const html = document.documentElement;
  html.dataset.tema = t;
  html.style.colorScheme = t === 'amarillo' ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', TEMAS[t].themeColor);
  return t;
}

/** Tema elegido por la persona, o null si todavía no elige. */
export function temaDePerfil(profile) {
  if (profile && TEMAS[profile.tema]) return profile.tema;
  return temaLocal();
}

export async function guardarTema(userId, tema) {
  escribir(CLAVE_TEMA, tema);
  aplicarTema(tema);
  const { error } = await supabase.from('profiles').update({ tema }).eq('user_id', userId);
  if (error) console.warn('tema (se guardó en este teléfono):', error.message);
}

/* ---------------- Horarios de comida ---------------- */
export const MOMENTOS = ['desayuno', 'almuerzo', 'once', 'cena'];
export const HORARIOS_INICIALES = { desayuno: '05:00', almuerzo: '11:00', once: '16:00', cena: '20:00' };
const CLAVE_HOR = 'comidia_horarios';
let horariosActuales = { ...HORARIOS_INICIALES, ...leer(CLAVE_HOR, {}) };

export const aMin = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};
export const aHHMM = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

export function horarios() {
  return horariosActuales;
}

/** Los carga desde el perfil (si la columna existe) o desde este teléfono. */
export function configurarHorarios(profile) {
  const base = profile?.horarios && typeof profile.horarios === 'object' ? profile.horarios : leer(CLAVE_HOR, {});
  horariosActuales = { ...HORARIOS_INICIALES, ...base };
}

export async function guardarHorarios(userId, nuevos) {
  horariosActuales = { ...HORARIOS_INICIALES, ...nuevos };
  escribir(CLAVE_HOR, horariosActuales);
  const { error } = await supabase.from('profiles').update({ horarios: horariosActuales }).eq('user_id', userId);
  if (error) console.warn('horarios (se guardaron en este teléfono):', error.message);
}

/** La comida que corresponde a la hora: la última cuyo inicio ya pasó; de madrugada sigue la cena. */
export function momentoPorHora(d = new Date(), hor = horariosActuales) {
  const m = d.getHours() * 60 + d.getMinutes();
  let actual = 'cena';
  for (const mom of MOMENTOS) if (m >= aMin(hor[mom])) actual = mom;
  return actual;
}

/**
 * Hora del aviso de cada comida (si a esa hora aún no la registra): una hora antes de que empiece la
 * siguiente; la cena, una hora y media después de su inicio. La misma regla usa la función send-reminders.
 */
export function horaAvisoComida(momento, hor = horariosActuales) {
  const h = { ...HORARIOS_INICIALES, ...hor };
  const i = MOMENTOS.indexOf(momento);
  const inicio = aMin(h[momento]);
  let min = momento === 'cena' ? inicio + 90 : aMin(h[MOMENTOS[i + 1]]) - 60;
  if (min <= inicio) min = inicio + 60;
  return aHHMM(Math.min(min, 23 * 60 + 45));
}

/* ---------------- Días cerrados ---------------- */
const CLAVE_CERR = 'comidia_dias_cerrados';
let cerradosEnBase = true;

export async function cargarCerrados() {
  const { data, error } = await supabase.from('dias_cerrados').select('log_date');
  if (error) {
    cerradosEnBase = false;
    return new Set(leer(CLAVE_CERR, []));
  }
  cerradosEnBase = true;
  return new Set(data.map((d) => d.log_date));
}

export async function cerrarDia(userId, fecha, cerrar) {
  if (cerradosEnBase) {
    const r = cerrar
      ? await supabase.from('dias_cerrados').upsert({ user_id: userId, log_date: fecha })
      : await supabase.from('dias_cerrados').delete().eq('log_date', fecha);
    if (!r.error) return;
    cerradosEnBase = false;
  }
  const s = new Set(leer(CLAVE_CERR, []));
  if (cerrar) s.add(fecha);
  else s.delete(fecha);
  escribir(CLAVE_CERR, [...s]);
}

/* ---------------- Usos de frecuentes ---------------- */
const CLAVE_USOS = 'comidia_usos_frecuentes';
export function usosDe(f) {
  if (typeof f.usos === 'number') return f.usos;
  return leer(CLAVE_USOS, {})[f.id] ?? 0;
}

export async function sumarUso(f, delta = 1) {
  if (typeof f.usos === 'number') {
    const { error } = await supabase.from('favorite_meals')
      .update({ usos: Math.max(0, f.usos + delta), usada_at: new Date().toISOString() }).eq('id', f.id);
    if (!error) return;
  }
  const m = leer(CLAVE_USOS, {});
  m[f.id] = Math.max(0, (m[f.id] ?? 0) + delta);
  escribir(CLAVE_USOS, m);
}
