// Cache only this panel's public files. Network wins, including for both feeds.
const prefix = 'panel-inwestora-shell-';
const version = prefix + '1';
const scope = self.registration.scope;
const assets = [
  './', 'styles.css', 'fonts.css', 'fonts/manrope-latin.woff2', 'fonts/manrope-latin-ext.woff2',
  'manifest.webmanifest', 'icons/inwestor-32.png', 'icons/inwestor-180.png',
  'icons/inwestor-192.png', 'icons/inwestor-512.png', 'vendor/chart.umd.js',
  'data/bundle.js', 'data/live.js', 'data/weekly.js', 'js/weekly.js', 'js/barometer.js',
  'js/model.js', 'js/private.js', 'js/tiles.js', 'js/defs.js', 'js/defs2.js', 'js/main.js', 'js/mobile.js'
].map(path => new URL(path, scope).href);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache =>
    cache.addAll(assets.map(url => new Request(url, {cache: 'reload'})))
  ).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(k => k.startsWith(prefix) && k !== version)
    .map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(scope)) return;
  const url = new URL(req.url);
  url.search = '';
  url.hash = '';
  const key = url.href === scope + 'index.html' ? scope : url.href;
  if (!assets.includes(key)) return;
  event.respondWith((async () => {
    let response;
    try {
      response = await fetch(req, {cache: 'no-cache'});
    } catch (err) {
      return (await caches.match(key, {cacheName: version})) || Response.error();
    }
    if (response.ok && !response.redirected) {
      const copy = response.clone();
      event.waitUntil(caches.open(version).then(cache => cache.put(key, copy)).catch(() => {}));
    } else if (response.status >= 500) {
      return (await caches.match(key, {cacheName: version})) || response;
    }
    return response;
  })());
});
