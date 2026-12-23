/* Service Worker: macht das Spiel offline startbar („Aufs Handy legen“).
   Erst aus dem Netz laden (dann gibt es immer die neueste Fassung), ohne Netz aus dem Zwischenspeicher. */
var SPEICHER = 'fehnwerft-v4';
var DATEIEN = ['./', 'index.html', 'manifest.json', 'css/style.css', 'lib/three.js',
  'js/data.js', 'js/sound.js', 'js/musik.js', 'js/klangwelt.js', 'js/logic.js', 'js/render.js', 'js/werftplan.js', 'js/render-3d-nach.js', 'js/render-3d-effekte.js', 'js/menschen.js', 'js/modelle.js', 'js/render-3d-modelle.js',
  'js/render-3d.js', 'js/render-3d-leben.js', 'js/emsfahrt.js', 'js/emsfahrt-3d.js', 'js/kran.js', 'js/finanzen.js', 'js/ui.js', 'js/main.js',
  'bilder/symbol-192.png', 'bilder/symbol-512.png', 'bilder/symbol-180.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(SPEICHER).then(function (c) { return c.addAll(DATEIEN); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (namen) {
    return Promise.all(namen.filter(function (n) { return n !== SPEICHER; }).map(function (n) { return caches.delete(n); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(function (antwort) {
    if (antwort.ok) {
      var kopie = antwort.clone();
      caches.open(SPEICHER).then(function (c) { c.put(e.request, kopie); });
    }
    return antwort;
  }).catch(function () {
    return caches.match(e.request, { ignoreSearch: true });   // ?v=… aus der Online-Fassung nicht beachten
  }));
});
