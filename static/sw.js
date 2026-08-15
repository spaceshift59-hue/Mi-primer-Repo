const CACHE_NAME = 'mi-diario-shell-v1';
const APP_SHELL = [
    '/',
    '/css/style.css',
    '/js/main.js',
    '/manifest.webmanifest'
];
const ICON_ASSETS = [
    '/icons/icon-192.png',
    '/icons/icon-512.png'
];

self.addEventListener('install', (event) => {
    event.waitUntil(caches.open(CACHE_NAME).then(async (cache) => {
        await cache.addAll(APP_SHELL);

        // Los iconos son opcionales hasta que se añadan los PNG indicados.
        await Promise.all(ICON_ASSETS.map(async (url) => {
            const response = await fetch(url);
            if (response.ok) await cache.put(url, response);
        }).map((request) => request.catch(() => undefined)));
    }));
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) => Promise.all(
            keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
        )).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const requestUrl = new URL(event.request.url);

    if (requestUrl.origin !== self.location.origin) return;

    // La API nunca se guarda en caché: debe llegar a la red o fallar.
    if (requestUrl.pathname.startsWith('/api/')) {
        event.respondWith(fetch(event.request));
        return;
    }

    if (event.request.mode === 'navigate') {
        event.respondWith(caches.match('/').then((cached) => cached || fetch(event.request)));
        return;
    }

    event.respondWith(
        caches.match(event.request).then((cached) => cached || fetch(event.request))
    );
});
