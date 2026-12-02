// Keeps the board working without a network connection after it has been opened once.
// Hashed build files and pictograms never change under the same address, so they are served from the
// cache first. Pages and the other files are fetched from the network and the cache answers when the
// network does not. The model files have their own cache, which the page fills (src/local/assets.ts).
const CACHE = "goyai-app-v1";
const FIRST = ["/_next/static/", "/pictograms/"];
const SKIP = ["/ort/ort-wasm-simd-threaded.wasm", "/ort/manifest.json", "/api/"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      await cache.addAll(["/", "/review"]);
      // The pictograms follow in the background, and a failure leaves them to be cached when seen.
      fetch("/pictograms/manifest.json")
        .then((response) => response.json())
        .then((paths) => Promise.all(paths.map((path) => cache.add(path).catch(() => undefined))))
        .catch(() => undefined);
      await self.skipWaiting();
    }),
  );
});
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (SKIP.some((prefix) => url.pathname.startsWith(prefix))) return;

  const cacheFirst = FIRST.some((prefix) => url.pathname.startsWith(prefix));
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      if (cacheFirst) {
        const hit = await cache.match(request);
        if (hit) return hit;
      }
      try {
        const response = await fetch(request);
        if (response.ok) cache.put(request, response.clone());
        return response;
      } catch (error) {
        const hit = await cache.match(request, { ignoreSearch: request.mode === "navigate" });
        if (hit) return hit;
        throw error;
      }
    }),
  );
});
