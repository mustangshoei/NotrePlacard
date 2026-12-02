/* Les 120 dessins embarqués (hors ligne, sans Drive), lus depuis assets/illustrations/transparent/.
   On garde le contenu intérieur du <svg> : la tuile crème vient du CSS (.thumb, .pic). */
const files = import.meta.glob("../../assets/illustrations/transparent/*.svg", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

export const ART: Record<string, string> = {};
for (const [path, svg] of Object.entries(files)) {
  const key = path.split("/").pop()!.replace(/\.svg$/, "");
  ART[key] = svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
}
