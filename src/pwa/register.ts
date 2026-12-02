/* Enregistre le service worker (build seulement) et propose les mises à jour sans jamais recharger de force. */
type Notify = (msg: string, label?: string, action?: () => void) => void;

export function registerServiceWorker(notify: Notify) {
  if (!("serviceWorker" in navigator)) return;
  let wanted = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (wanted) location.reload(); });

  const offer = (worker: ServiceWorker) =>
    notify("Une nouvelle version du carnet est prête.", "Mettre à jour", () => { wanted = true; worker.postMessage("skipWaiting"); });

  navigator.serviceWorker.register("./sw.js").then((reg) => {
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    reg.addEventListener("updatefound", () => {
      const worker = reg.installing;
      worker?.addEventListener("statechange", () => {
        /* première installation : rien à proposer ; mise à jour : on propose */
        if (worker.state === "installed" && navigator.serviceWorker.controller) offer(worker);
      });
    });
    /* au retour sur l'appli, on regarde s'il y a du nouveau */
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
  }).catch(() => { /* sans service worker, l'appli marche quand même (en ligne) */ });
}
