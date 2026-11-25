// Plainsight service worker: static-shell caching for installability/offline launch, plus push notifications.
// API responses are deliberately never cached: account data must always come from the live read-only API.
const STATIC_CACHE = "plainsight-static-v1";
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
    event.respondWith(fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(STATIC_CACHE).then((cache) => cache.put("/", copy));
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
