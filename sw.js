// OHW Library service worker
var SHELL = 'ohw-shell-v2';
var FILES = 'ohw-files';
var SHELL_FILES = ['./', 'index.html', 'menu.html', 'viewer.html', 'app.js', 'manifest.webmanifest',
  'lib/pdf.min.mjs', 'lib/pdf.worker.min.mjs',
  'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(SHELL).then(function (c) { return c.addAll(SHELL_FILES); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('ohw-shell-') === 0 && k !== SHELL; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // Drawings: cache first, then network (and save for next time)
  if (url.pathname.indexOf('/_source/') > -1) {
    var key = url.origin + url.pathname;
    e.respondWith(caches.open(FILES).then(function (c) {
      return c.match(key).then(function (hit) {
        if (hit) return hit;
        return fetch(key).then(function (res) {
          if (res.ok) c.put(key, res.clone());
          return res;
        });
      });
    }));
    return;
  }

  // App files: network first so updates come through, fall back to cache when offline
  e.respondWith(fetch(req).then(function (res) {
    if (res.ok) { var copy = res.clone(); caches.open(SHELL).then(function (c) { c.put(req, copy); }); }
    return res;
  }).catch(function () {
    return caches.match(req, { ignoreSearch: true }).then(function (hit) {
      return hit || caches.match('index.html');
    });
  }));
});
