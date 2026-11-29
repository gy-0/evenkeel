// Plainsight service worker: static-shell caching for installability/offline launch, plus push notifications.
// API responses are deliberately never cached: account data must always come from the live read-only API.
const STATIC_CACHE = "plainsight-static-v2";
const SHELL = ["/", "/manifest.webmanifest", "/icon.svg", "/icon-192.png", "/icon-512.png"];

async function shellUrls() {
  const response = await fetch("/", { cache: "no-store" });
  const html = await response.text();
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
  const css = await Promise.all(assets.filter((u) => u.endsWith(".css")).map(async (u) => (await fetch(u, { cache: "no-store" })).text()));
  const fonts = css.flatMap((text) => [...text.matchAll(/url\((?:["']?)(\/assets\/[^)"']+)(?:["']?)\)/g)].map((m) => m[1]));
  return [...new Set(["/", ...SHELL, ...assets, ...fonts])];
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    shellUrls()
      .then((urls) => caches.open(STATIC_CACHE).then((cache) => Promise.allSettled(urls.map((u) => cache.add(u)))))
      .catch(() => {})
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== STATIC_CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    // Every page is the same app shell, so the cache story is "/" plus its assets — but they must move as a unit:
    // caching the HTML before its assets means the offline fallback can reference chunks that were never stored,
    // and a soft refresh then paints nothing. Assets first, the shell only once they are all in.
    event.respondWith(fetch(request).then(async (response) => {
      if (response.ok) {
        const copy = response.clone();
        const forCache = copy.clone();
        copy.text().then(async (html) => {
          try {
            const cache = await caches.open(STATIC_CACHE);
            const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
            const results = await Promise.allSettled(assets.map(async (u) => {
              if (!(await cache.match(u))) {
                const r = await fetch(u);
                if (r.ok) await cache.put(u, r);
                else throw new Error("asset fetch failed");
              }
            }));
            if (results.every((r) => r.status === "fulfilled")) {
              const stale = (await cache.keys()).filter((req) => req.pathname.startsWith("/assets/") && !assets.includes(req.pathname));
              await Promise.all(stale.map((req) => cache.delete(req)));
              await cache.put("/", forCache);
            }
          } catch { /* a half-written shell is worse than none */ }
        });
      }
      return response;
    }).catch(() => caches.match(request).then((hit) => hit || caches.match("/"))));
    return;
  }

  if (["script", "style", "font", "image", "manifest"].includes(request.destination)) {
    event.respondWith(caches.match(request).then((hit) => hit || fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
      }
      return response;
    })));
  }
});

self.addEventListener("push", (event) => {
  let data = { title: "Plainsight", body: "" };
  if (event.data) {
    try { data = event.data.json(); } catch { data = { title: "Plainsight", body: event.data.text() }; }
  }
  event.waitUntil(self.registration.showNotification(data.title || "Plainsight", { body: data.body || "", tag: data.tag, icon: "/icon-192.png", badge: "/icon-192.png", data: { url: data.url || "/" } }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const client of list) { if ("focus" in client) { client.navigate(url); return client.focus(); } }
    return self.clients.openWindow(url);
  }));
});
