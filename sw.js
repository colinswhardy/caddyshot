const CACHE_NAME = 'caddyshot-v23';
const LOCAL_HTML = ['./', './index.html', './manifest.json'];
const CDN_ASSETS = [
  'https://unpkg.com/maplibre-gl@3.6.2/dist/maplibre-gl.js',
  'https://unpkg.com/maplibre-gl@3.6.2/dist/maplibre-gl.css',
  'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,600;0,700;1,600&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap',
  'https://cdn.tailwindcss.com',
  'https://img.icons8.com/color/512/golf-ball.png',
  'https://img.icons8.com/color/192/golf-ball.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      // Bypass browser HTTP disk cache for local app shell files so updates are never stale
      await Promise.all(
        LOCAL_HTML.map((url) =>
          fetch(url, { cache: 'reload' }).then((res) => {
            if (res && res.ok) return cache.put(url, res);
          })
        )
      );
      await cache.addAll(CDN_ASSETS);
    }).catch(err => console.warn("SW install cache warning:", err))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;

  const reqUrl = e.request.url;
  const isSameOrigin = reqUrl.startsWith(self.location.origin);
  const isStaticCdn =
    reqUrl.includes('unpkg.com') ||
    reqUrl.includes('fonts.googleapis.com') ||
    reqUrl.includes('fonts.gstatic.com') ||
    reqUrl.includes('cdn.tailwindcss.com') ||
    reqUrl.includes('img.icons8.com');

  // Never intercept external API or tile fetches (Fitness Tracker, Supabase, Overpass, Gemini, Esri/Google tiles)
  if (!isSameOrigin && !isStaticCdn) return;

  const isHtmlNav =
    e.request.mode === 'navigate' ||
    e.request.destination === 'document' ||
    e.request.url.endsWith('/caddyshot/') ||
    e.request.url.endsWith('/index.html');

  if (isHtmlNav) {
    // Network-First for HTML shell so phone always gets latest deploy, with full offline fallback
    e.respondWith(
      fetch(e.request, { cache: 'no-cache' })
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(e.request, copy);
              cache.put('./', response.clone());
            });
          }
          return response;
        })
        .catch(async () => {
          return (
            (await caches.match(e.request)) ||
            (await caches.match('./')) ||
            (await caches.match('./index.html')) ||
            new Response('Offline – please reconnect.', { status: 503, headers: { 'Content-Type': 'text/plain' } })
          );
        })
    );
    return;
  }

  // Cache-First for static assets & map scripts
  e.respondWith(
    caches.match(e.request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }
      return fetch(e.request).then((response) => {
        if (response && response.status === 200 && (e.request.url.startsWith(self.location.origin) || e.request.url.includes('unpkg.com') || e.request.url.includes('googleapis.com'))) {
          const responseToCache = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(e.request, responseToCache);
          });
        }
        return response;
      });
    }).catch(() => {
      return new Response('Offline – please reconnect.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain' }
      });
    })
  );
});
