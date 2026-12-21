// CERO · Service worker: funciona sin conexión (caché de la app, no de datos).
const CACHE = 'cero-v1.6.7';
const ASSETS = ['./', './index.html', './css/styles.css', './css/pro.css', './css/fintech.css', './js/app.js', './js/tema.js', './js/engine.js', './js/schema.js', './js/store.js', './js/demo.js', './js/ui/core.js', './js/ui/shell.js', './js/ui/v-inicio.js', './js/ui/v-dinero.js', './js/ui/v-deudas.js', './js/ui/v-plan.js', './js/ui/v-perfil.js', './js/ui/v-alertas.js', './js/ui/v-calendario.js', './js/ui/v-consulta.js', './js/ui/v-diario.js', './js/ui/v-confirmar.js', './js/ui/v-pagosmes.js', './js/ui/v-simular.js', './js/ui/v-cierre.js', './js/ui/v-arranque.js', './js/ui/v-historial.js', './js/ui/v-cuenta.js', './js/nube.js', './js/config.js', './js/ics.js', './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
