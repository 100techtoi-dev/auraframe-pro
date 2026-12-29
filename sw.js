const CACHE = 'auraframe-pro-v33-pure';
const ASSETS = [
  './',
  './styles.css',
  './aura-bus.js',
  './aura-wasm.js',
  './aura-zip.js',
  './aura-pdf.js',
  './aura-vision.js',
  './global-presets.mjs',
  './engine.js',
  './ai-studio.js',
  './app.js',
  './pdf-privacy-engine.js',
  './pdf-suite-app.js',
  './realm-network.js',
  './universe-hub.js',
  './aura-qr.js',
  './realm-dev.js',
  './realm-finance.js',
  './aura-pdf-forge.js',
  './realm-pdf-forge.js',
  './aura-unzip.js',
  './realm-media.js',
  './aura-complaint.js',
  './manifest.webmanifest',
  './icon.svg'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) =>
      Promise.allSettled(ASSETS.map((url) => c.add(url)))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin || e.request.method !== 'GET' || url.pathname.startsWith('/api/')) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, clone));
        }
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
