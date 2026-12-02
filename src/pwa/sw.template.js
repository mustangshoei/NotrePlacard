/*
 * Service worker du Carnet Commun (gabarit : la liste des fichiers et la version
 * sont injectées au build par config/vite.config.ts → dist/sw.js).
 *
 * - Coquille de l'appli : en cache au premier passage, servie depuis le cache (hors ligne, démarrage instantané).
 * - Polices Google : gardées en cache après le premier chargement.
 * - Google (connexion, Drive, Picker) et la page /spike/ : jamais interceptés.
 * - Nouvelle version : installée en arrière-plan, activée quand l'utilisateur accepte (ou au prochain lancement).
 */
const VERSION = "__VERSION__";
const FILES = __FILES__;
const APP = `carnet-app-${VERSION}`;
const FONTS = "carnet-fonts";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(APP).then((cache) => cache.addAll(FILES)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith("carnet-app-") && key !== APP) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data === "skipWaiting") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const scope = new URL(self.registration.scope);

  if (url.origin === scope.origin) {
    if (!url.pathname.startsWith(scope.pathname) || url.pathname.startsWith(scope.pathname + "spike/")) return;
    if (req.mode === "navigate") {
      event.respondWith(caches.match(scope.href, { cacheName: APP, ignoreVary: true }).then((hit) => hit || fetch(req)));
      return;
    }
    event.respondWith(caches.match(req, { cacheName: APP, ignoreSearch: true, ignoreVary: true }).then((hit) => hit || fetch(req)));
    return;
  }

  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    event.respondWith((async () => {
      const cache = await caches.open(FONTS);
      const hit = await cache.match(req);
      const fresh = fetch(req).then((res) => { if (res.ok || res.type === "opaque") cache.put(req, res.clone()); return res; }).catch(() => hit);
      return hit || fresh;
    })());
  }
});
