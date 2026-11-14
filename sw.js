const CACHE = 'duo-personal-shell-1';
const FILES = ['./','./index.html','./styles.css','./tokens.css','./core.js','./store.js','./app.js','./manifest.webmanifest','./icon.svg','./icon-192.png','./icon-512.png','./fonts/barlow-regular.woff2','./fonts/barlow-semibold.woff2','./fonts/barlow-condensed-semibold.woff2'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  // Keep other applications' caches and every IndexedDB database intact.
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('duo-personal-shell-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(new URL('./', self.location).pathname)) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).then(response => {
      if (response.ok) { const copy = response.clone(); event.waitUntil(caches.open(CACHE).then(cache => cache.put('./index.html',copy))); }
      return response;
    }).catch(() => caches.match('./index.html')));
  } else {
    event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request)));
  }
});
