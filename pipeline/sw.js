// The page contains the entire catalog. Posters are immutable within one build's poster version.
const ROOT = self.registration.scope;
const VERSION = "__POSTER_V__";
const CACHE = "agamotto-" + VERSION;

async function save(key, response) {
  const cache = await caches.open(CACHE);
  await cache.put(key, response);
}

const read = (key) => caches.match(key, { cacheName: CACHE }).catch(() => undefined);
const valid = (response, type) => response?.status === 200 && !response.redirected &&
  response.headers.get("Content-Type")?.split(";")[0] === type;

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const response = await fetch(ROOT, { cache: "no-cache" });
    if (!valid(response, "text/html")) throw new Error("Could not cache the catalog");
    await save(ROOT, response);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith("agamotto-") && key !== CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function catalog(event) {
  // The query and fragment belong to the browser. Revalidate one canonical copy for every route.
  const response = await fetch(ROOT, { cache: "no-cache" }).catch(() => null);
  if (valid(response, "text/html")) {
    event.waitUntil(save(ROOT, response.clone()).catch(() => {}));
  } else if (!response || response.status >= 500) {
    return await read(ROOT) || response || Response.error();
  }
  return response;
}

function isPoster(url) {
  if (typeof url !== "string" || !url.startsWith(ROOT)) return false;
  return /^posters\/(full\/)?[a-z0-9-]+\.webp\?v=[a-f0-9]{8}$/.test(url.slice(ROOT.length)) && url.endsWith("?v=" + VERSION);
}

async function poster(url, event) {
  const cached = await read(url);
  if (cached) return cached;
  const response = await fetch(url, { cache: "force-cache" });
  if (valid(response, "image/webp")) event.waitUntil(save(url, response.clone()).catch(() => {}));
  return response;
}

self.addEventListener("fetch", (event) => {
  const { method, mode, destination, url } = event.request;
  if (method !== "GET" || !url.startsWith(ROOT)) return;
  const path = url.slice(ROOT.length).split(/[?#]/)[0];
  if (mode === "navigate" && (path === "" || path === "index.html")) event.respondWith(catalog(event));
  else if (destination === "image" && isPoster(url)) event.respondWith(poster(url, event));
});

// Only warm the versioned images that were already loading on the first visit.
self.addEventListener("message", (event) => {
  if (isPoster(event.data)) event.waitUntil(poster(event.data, event).catch(() => {}));
});
