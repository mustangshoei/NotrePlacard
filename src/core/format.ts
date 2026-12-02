/* Mise en forme française (nombres, unités, euros, dates). Pure : Intl seulement. */
import { PLURAL, type Unit } from "./units";

export const fmt = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 3 });
export const unitLabel = (u: Unit, q: number) => (q >= 2 && PLURAL[u] ? PLURAL[u]! : u);
export const qtyText = (q: number, u: Unit) => `${fmt(q)} ${unitLabel(u, q)}`;
export const euros = (n: number) =>
  n.toLocaleString("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: Number.isInteger(n) ? 0 : 2 });

/** Date locale AAAA-MM-JJ, décalée de `offset` jours dans le passé. */
export function today(offset = 0, now: number = Date.now()) {
  const d = new Date(now);
  d.setDate(d.getDate() - offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export const dateText = (iso: string, short?: boolean) =>
  new Date(iso + "T12:00:00").toLocaleDateString(
    "fr-FR",
    short ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" },
  );
