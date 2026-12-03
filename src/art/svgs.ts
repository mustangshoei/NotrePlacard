/* Les dessins embarqués (hors ligne, sans Drive), lus depuis assets/illustrations/transparent/.
   On garde le contenu intérieur du <svg> : la tuile crème vient du CSS (.thumb, .pic). */
import { artColors, splitArtKey } from "../core/art";

const files = import.meta.glob("../../assets/illustrations/transparent/*.svg", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

export const ART: Record<string, string> = {};
for (const [path, svg] of Object.entries(files)) {
  const key = path.split("/").pop()!.replace(/\.svg$/, "");
  ART[key] = svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
}

/** Un dessin existe-t-il (clé simple ou variante « base~id ») ? */
export const hasArt = (key: string) => key in ART;

/** Contenu SVG d'une clé ; pour une variante, le dessin de base aux couleurs remplacées. "" si inconnu. */
export function svgFor(key: string): string {
  if (key in ART) return ART[key];
  const { base } = splitArtKey(key), colors = artColors(key);
  if (!(base in ART) || !colors) return "";
  return Object.entries(colors).reduce((svg, [from, to]) => svg.split(from).join(to), ART[base]);
}
