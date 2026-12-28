/* Folio service worker — app shell cached for offline, covers cached as they load,
   search always live. */
const SHELL = "folio-shell-v1";
const COVERS = "folio-covers-v1";
const ASSETS = ["./", "index.html", "styles.css", "app.js", "books.json", "icon.svg", "manifest.webmanifest"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(k => k !== SHELL && k !== COVERS).map(k => caches.delete(k)))
  ).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if(u.hostname === "openlibrary.org") return;                       // search: always live
  if(u.hostname === "covers.openlibrary.org"){                       // covers: cache-first
    e.respondWith(caches.open(COVERS).then(async c => {
      const hit = await c.match(e.request);
      if(hit) return hit;
      const r = await fetch(e.request);
      if(r.ok) c.put(e.request, r.clone());
      return r;
    }).catch(() => fetch(e.request)));
    return;
  }
  if(u.origin === location.origin){                                  // shell: cache, then network
    e.respondWith(caches.match(e.request, {ignoreSearch:true}).then(hit =>
      hit || fetch(e.request).then(r => {
        if(r.ok) caches.open(SHELL).then(c => c.put(e.request, r.clone()));
        return r;
      })));
  }
});
