import "./styles.css";
import { notify, start } from "./ui/app.js";
import { registerServiceWorker } from "./pwa/register";

/* Démarrage : si ça échoue ou traîne, on le dit (avec la cause) au lieu de rester sur « Chargement… ». */
const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
function stuck(reason: string) {
  const main = document.querySelector("#main");
  if (!main || main.childElementCount) return;
  main.innerHTML = `<div class="empty" style="margin-top:24px"><strong>Le carnet ne démarre pas</strong>${escape(reason)}<br><button type="button" id="reloadApp">Recharger</button></div>`;
  document.querySelector("#reloadApp")?.addEventListener("click", () => location.reload());
}
const slow = setTimeout(() => stuck("Le démarrage prend plus de 10 secondes (stockage du navigateur occupé par un autre onglet ?)."), 10_000);

start()
  .then(() => { if (import.meta.env.PROD) registerServiceWorker(notify); })
  .catch((e: unknown) => { console.error(e); stuck(`Erreur : ${e instanceof Error ? e.message : String(e)}`); })
  .finally(() => clearTimeout(slow));

/* même sans démarrage complet, le service worker doit pouvoir livrer une version corrigée */
if (import.meta.env.PROD) setTimeout(() => registerServiceWorker(notify), 12_000);
