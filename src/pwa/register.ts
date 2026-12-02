/*
 * Enregistre le service worker (build seulement).
 * Nouvelle version trouvée AVANT tout geste de l'utilisateur → installée et rechargée tout de suite
 * (rien n'est en cours de saisie). Après un premier geste → proposée par une notification,
 * jamais imposée en pleine saisie.
 */
type Notify = (msg: string, label?: string, action?: () => void) => void;

let registered = false;
export function registerServiceWorker(notify: Notify) {
  if (registered || !("serviceWorker" in navigator)) return;
  registered = true;
  let wanted = false, touched = false;
  const mark = () => { touched = true; };
  addEventListener("pointerdown", mark, { once: true, capture: true });
  addEventListener("keydown", mark, { once: true, capture: true });
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (wanted) location.reload(); });

  const offer = (worker: ServiceWorker) => {
    const apply = () => { wanted = true; worker.postMessage("skipWaiting"); };
    if (!touched) apply();
    else notify("Une nouvelle version du carnet est prête.", "Mettre à jour", apply);
  };

  navigator.serviceWorker.register("./sw.js").then((reg) => {
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    reg.addEventListener("updatefound", () => {
      const worker = reg.installing;
      worker?.addEventListener("statechange", () => {
        /* première installation : rien à proposer ; mise à jour : on applique ou on propose */
        if (worker.state === "installed" && navigator.serviceWorker.controller) offer(worker);
      });
    });
    reg.update().catch(() => {});
    /* au retour sur l'appli, on regarde s'il y a du nouveau */
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
  }).catch(() => { /* sans service worker, l'appli marche quand même (en ligne) */ });
}
