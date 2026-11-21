/* Service Worker BOP Impression Gestion.
 * - Fichiers statiques : cache d'abord (mis à jour à chaque nouvelle version).
 * - Pages : réseau d'abord, page /offline si pas de connexion.
 * - Jamais de cache pour les requêtes non-GET ni pour /health.
 * - Notifications push FCM (messages « data » : title, body, url) gérées ici (un seul SW par scope).
 */
const VERSION = 'v0.3.0';
const STATIC_CACHE = `bop-static-${VERSION}`;
const PAGES_CACHE = `bop-pages-${VERSION}`;
const PRECACHE = [
  '/offline',
  '/css/app.css',
  '/js/app.js',
  '/js/anime.js',
  '/img/logo-bop.png',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => ![STATIC_CACHE, PAGES_CACHE].includes(k)).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

const isStatic = (url) => /^\/(css|js|img|icons)\//.test(url.pathname) || url.pathname === '/manifest.webmanifest';

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname === '/health') return;

  if (isStatic(url)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(PAGES_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || caches.match('/offline'))),
    );
  }
});

// --- Notifications push (FCM) ---
self.addEventListener('push', (event) => {
  let payload;
  try {
    payload = event.data ? event.data.json() : {};
  } catch (_e) {
    payload = {};
  }
  const data = payload.data || payload.notification || {};
  const title = data.title || 'BOP Impression';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/favicon-32.png',
      data: { url: data.url || '/notifications' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const existing = list.find((c) => c.url.startsWith(self.location.origin));
      if (existing) return existing.navigate(target.href).then((c) => c && c.focus());
      return self.clients.openWindow(target.href);
    }),
  );
});
