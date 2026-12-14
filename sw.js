// Permite usar la app sin señal: intenta la red y, si falla o demora, usa la copia guardada.
const CACHE = 'carga-v2';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'charts.js', 'coach.js', 'data.js', 'demo.js', 'sync.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  // Solo borra versiones viejas de esta app: otras páginas del mismo github.io comparten este espacio.
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('carga-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(r => { if (r.ok) cache.put(e.request.url.split('?')[0], r.clone()); return r; });
    if (!saved) return net;
    const slow = new Promise(ok => setTimeout(() => ok(saved), 2500));
    return Promise.race([net.catch(() => saved), slow]);
  })());
});
