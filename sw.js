/* Daff Online Radio FM: app shell cache. The live stream and live data are never cached. */
const CACHE = "daff-app-v4";
const SHELL = ["/", "/news", "/releases", "/opinion", "/app", "/assets/getapp.js", "/assets/pages.css", "/assets/pages.js", "/assets/app.js",
  "/assets/logo-mark.png", "/assets/icon-192.png", "/assets/icon-512.png", "/assets/daff.jpg"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;          // stream, now-playing, fonts, YouTube: straight to network
  // Network first so listeners always get the newest pages and news; cache is the offline fallback.
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(hit => hit || (req.mode === "navigate" ? caches.match("/") : Response.error())))
  );
});
