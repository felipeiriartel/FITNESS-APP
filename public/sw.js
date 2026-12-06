// Comidia · service worker: recordatorios y copia de la app para abrirla sin conexión.
// La página (index.html) se pide primero a la red, así cada versión nueva se ve al tiro;
// sin red (o si tarda más de 4 s) se usa la última copia. Los archivos con huella (/assets/…)
// y las imágenes se sirven desde la copia. Los datos (Supabase, Open Food Facts) nunca se guardan aquí:
// la app guarda su propia copia de los datos.

const APP = 'comidia-app-v1';
const ESTATICOS = 'comidia-estaticos-v1';
const MAX_ESTATICOS = 120;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(APP).then((c) => c.add('/')).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('comidia-') && k !== APP && k !== ESTATICOS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function recortar(cache) {
  const ks = await cache.keys();
  for (let i = 0; i < ks.length - MAX_ESTATICOS; i++) await cache.delete(ks[i]);
}

async function pagina(req) {
  const cache = await caches.open(APP);
  const red = fetch(req).then((r) => {
    if (r.ok) cache.put('/', r.clone());
    return r;
  });
  red.catch(() => {});
  const espera = new Promise((res) => setTimeout(res, 4000)).then(() => cache.match('/'));
  try {
    const r = await Promise.race([red, espera]);
    if (r) return r;
    return await red;
  } catch {
    return (await cache.match('/')) || Response.error();
  }
}

async function estatico(req) {
  const cache = await caches.open(ESTATICOS);
  const guardado = await cache.match(req);
  if (guardado) return guardado;
  const r = await fetch(req);
  if (r.ok || r.type === 'opaque') {
    await cache.put(req, r.clone());
    recortar(cache);
  }
  return r;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.mode === 'navigate' && url.origin === self.location.origin) {
    if (url.pathname.startsWith('/verificado')) return;
    e.respondWith(pagina(req));
    return;
  }
  const propio = url.origin === self.location.origin
    && (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/ilus/') || url.pathname.startsWith('/img/')
      || /\.(png|svg|webp|webmanifest)$/.test(url.pathname));
  const fuentes = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (propio || fuentes) e.respondWith(estatico(req));
});

self.addEventListener('push', (e) => {
  let datos = {};
  try {
    datos = e.data ? e.data.json() : {};
  } catch {
    datos = { body: e.data?.text() };
  }
  const titulo = datos.title || 'Comidia';
  e.waitUntil(
    self.registration.showNotification(titulo, {
      body: datos.body || '',
      tag: datos.tag || 'comidia',
      renotify: true,
      icon: '/icon-192.png',
      badge: '/badge-96.png',
      data: { url: datos.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/', self.location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ventanas) => {
      for (const v of ventanas) {
        if (v.url.startsWith(self.location.origin) && 'focus' in v) return v.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});
