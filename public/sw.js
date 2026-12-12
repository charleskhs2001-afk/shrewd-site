/* Shrewd service worker.
   Network first for every page, script and stylesheet, so a new version always shows
   as soon as it is online; the saved copy is only used when there is no connection.
   Nothing under /api/ is ever stored: prices, searches and accounts always come live. */
var CACHE = 'shrewd-v3';
var OFFLINE = '/offline.html';
var PRECACHE = [OFFLINE, '/styles.css', '/favicon.svg', '/icons/icon-192.png', '/fonts/Geist-Variable.woff2'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(PRECACHE); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function cacheable(url, req) {
  if (req.method !== 'GET') return false;
  if (url.origin !== self.location.origin) return false;
  if (url.pathname.indexOf('/api/') === 0) return false;
  if (url.pathname === '/sw.js') return false;
  return true;
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  var url = new URL(req.url);
  if (!cacheable(url, req)) return; // the browser handles it normally, never from our cache
  e.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok && res.type === 'basic') {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
      }
      return res;
    }).catch(function () {
      return caches.match(req).then(function (hit) {
        if (hit) return hit;
        if (req.mode === 'navigate') return caches.match(OFFLINE);
        return new Response('', { status: 504, statusText: 'Offline' });
      });
    })
  );
});
