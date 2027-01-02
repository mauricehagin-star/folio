/* Handed service worker — app shell cached for offline, covers cached as they load,
   search always live. */
const SHELL = "handed-shell-v31";
const COVERS = "handed-covers-v1";
const COVERS_MAX = 240;              // opaque responses count heavily against the storage quota: keep the recent ones
const VENDOR = "handed-vendor-v1";   // OCR and barcode runtimes, cached on first use (not precached: ~11 MB)
/* catalog2.json (3.4 MB) is NOT precached: a big download here can fail on a phone
   connection and a failed install leaves readers stuck on the old version. The fetch
   handler keeps it the first time it's asked for, and it has a cache of its own so a new
   version of the shell never throws it away. When catalog2.json itself changes, move this on, here and in app.js. */
const SHELF2 = "handed-catalog-v1";
const ASSETS = ["./", "index.html", "styles.css", "app.js", "books.json", "editorial.json", "icon.svg", "icon-192.png", "icon-512.png", "icon-maskable.png", "apple-touch-icon.png", "manifest.webmanifest",
  "fonts/figtree.woff2", "fonts/figtree-italic.woff2", "fonts/source-serif-4.woff2", "fonts/source-serif-4-italic.woff2"];
const COVER_HOSTS = ["covers.openlibrary.org", "images.gr-assets.com", "s.gr-assets.com",
  "books.google.com", "is1-ssl.mzstatic.com", "storage.googleapis.com"];   // thumbnails from the live sources too
const LIVE_HOSTS = ["openlibrary.org", "www.googleapis.com", "rss.applemarketingtools.com"];   // APIs: never cached

self.addEventListener("install", e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys =>
    // only ours, under the names this app has gone by: other sites can share this address
    Promise.all(keys.filter(k => /^(?:handed|folio|gloaming|inkling)-/.test(k) && ![SHELL, COVERS, VENDOR, SHELF2].includes(k)).map(k => caches.delete(k)))
  ).then(() => self.clients.claim()));
});
async function trimCovers(c){
  const keys = await c.keys();   // oldest first
  await Promise.all(keys.slice(0, Math.max(0, keys.length - COVERS_MAX)).map(k => c.delete(k)));
}
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if(u.origin === location.origin && u.pathname.endsWith("/pooled-notes.json")) return;   // always asked for fresh: the app keeps its own copy
  if(LIVE_HOSTS.includes(u.hostname)) return;                        // search + live sources: network only
  if(COVER_HOSTS.includes(u.hostname)){                              // covers: cache-first
    e.respondWith(caches.open(COVERS).then(async c => {
      // an <img> gets an opaque response, and that's fine to keep and replay for another
      // <img>; the bookplate asks with CORS, where an opaque copy would be an error
      const hit = await c.match(e.request);
      if(hit && !(hit.type === "opaque" && e.request.mode === "cors")) return hit;
      const r = await fetch(e.request);
      if(r.ok || r.type === "opaque") e.waitUntil(c.put(e.request, r.clone()).then(() => trimCovers(c)).catch(() => {}));
      return r;
    }).catch(() => fetch(e.request)));
    return;
  }
  if(u.origin === location.origin && u.pathname.includes("/vendor/")){ // OCR and barcode runtimes: cache-first on first use
    e.respondWith(caches.open(VENDOR).then(async c => {
      const hit = await c.match(e.request);
      if(hit) return hit;
      const r = await fetch(e.request);
      if(r.ok) e.waitUntil(c.put(e.request, r.clone()).catch(() => {}));
      return r;
    }).catch(() => fetch(e.request)));
    return;
  }
  if(u.origin === location.origin){                                  // shell: cache, then network
    e.respondWith(caches.match(e.request, {ignoreSearch:true}).then(hit =>
      hit || fetch(e.request).then(r => {
        if(r.ok && e.request.method === "GET"){
          const copy = r.clone();   // taken before the page starts reading: once it has, there's nothing left to copy
          e.waitUntil(caches.open(u.pathname.endsWith("/catalog2.json") ? SHELF2 : SHELL).then(c => c.put(e.request, copy)).catch(() => {}));
        }
        return r;
      })));
  }
});
