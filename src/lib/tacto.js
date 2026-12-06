// Respuesta táctil corta (solo teléfonos que la permiten, como Android; en iPhone no hace nada).
// Respeta «reducir movimiento».
const quieto = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function vibrar(tipo = 'toque') {
  if (quieto() || !navigator.vibrate) return;
  const patrones = { toque: 8, ok: [12, 40, 18], aviso: [30, 60, 30] };
  try { navigator.vibrate(patrones[tipo] ?? 8); } catch { /* sin vibración */ }
}
