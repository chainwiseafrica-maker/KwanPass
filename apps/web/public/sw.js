const CACHE = "kwanpass-shell-v5";

function scopePath() {
  const path = new URL(self.registration.scope).pathname;
  return path.endsWith("/") ? path : `${path}/`;
}

function shellUrls() {
  const base = scopePath();
  return ["", "manifest.webmanifest", "icon.svg", "icon-maskable.svg", "icon-maskable.png", "icon-192.png", "icon-512.png", "apple-touch-icon.png"].map((item) => base + item);
}

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(shellUrls())).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  const base = scopePath();
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(base) || url.pathname.startsWith(`${base}api`) || url.pathname.startsWith(`${base}sandbox`)) return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request).then((cached) => cached || caches.match(base))),
  );
});
