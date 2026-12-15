const SHELL_CACHE = "book6pro-shell-v2.0.0";
const DATA_CACHE = "book6pro-data-v2.0.0";

const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./bridge.js",
  "./charts.js",
  "./format.js",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon-180.png",
  "./icons/favicon-32.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== SHELL_CACHE && k !== DATA_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

function isCloudDataRequest(url) {
  return (
    (url.hostname === "raw.githubusercontent.com" &&
      url.pathname.includes("/book6pro-monitor/") &&
      url.pathname.endsWith(".json")) ||
    url.pathname.endsWith("/latest_status.json") ||
    url.pathname.endsWith("/price_history.json") ||
    url.pathname.endsWith("/weekly_summary.json")
  );
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // Network-First with normalized cache key for audited cloud JSON files
  if (isCloudDataRequest(url)) {
    const cacheKey = `${url.origin}${url.pathname}`;
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(DATA_CACHE).then((cache) => cache.put(cacheKey, copy));
          }
          return res;
        })
        .catch(() =>
          caches.open(DATA_CACHE).then(async (cache) => {
            const cached = await cache.match(cacheKey);
            return (
              cached ||
              new Response(JSON.stringify({ error: "offline" }), {
                status: 503,
                headers: { "Content-Type": "application/json" },
              })
            );
          })
        )
    );
    return;
  }

  // Same-origin app shell: Cache-First with background refresh (stale-while-revalidate)
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        const cached = await cache.match(req, { ignoreSearch: true });
        const networkPromise = fetch(req)
          .then((res) => {
            if (res && res.ok && res.type === "basic") {
              cache.put(req, res.clone());
            }
            return res;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }
        const net = await networkPromise;
        if (net) return net;
        return cache.match("./index.html");
      })
    );
  }
});
