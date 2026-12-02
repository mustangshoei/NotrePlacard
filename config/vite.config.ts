/// <reference types="vitest/config" />
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

const projet = fileURLToPath(new URL("..", import.meta.url));
const racine = projet + "src";
const publics = join(racine, "public");

const fichiers = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? fichiers(join(dir, f)) : [join(dir, f)]));

/* Génère dist/sw.js : la liste exacte des fichiers du build et une version qui change avec leur contenu. */
function serviceWorker(): Plugin {
  return {
    name: "carnet-service-worker",
    apply: "build",
    generateBundle(_, bundle) {
      const hash = createHash("sha256");
      const list = ["./"];
      for (const [name, out] of Object.entries(bundle).sort(([a], [b]) => a.localeCompare(b))) {
        if (name.endsWith(".map")) continue;
        list.push(name);
        hash.update(name).update(out.type === "chunk" ? out.code : out.source);
      }
      for (const f of fichiers(publics).sort()) {
        const name = relative(publics, f).replaceAll("\\", "/");
        list.push(name);
        hash.update(name).update(readFileSync(f));
      }
      const source = readFileSync(join(racine, "pwa/sw.template.js"), "utf8")
        .replace("__VERSION__", hash.digest("hex").slice(0, 12))
        .replace("__FILES__", JSON.stringify(list));
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}

export default defineConfig({
  /* la page d'entrée vit dans src/ (src/index.html) */
  root: racine,
  /* chemins relatifs : le même build marche sur https://mustangshoei.github.io/NotrePlacard/ et en local */
  base: "./",
  publicDir: publics,
  plugins: [serviceWorker()],
  server: { port: 5173, strictPort: true, host: "localhost", fs: { allow: [projet] } },
  preview: { port: 4173, strictPort: true, host: "localhost" },
  build: { outDir: projet + "dist", emptyOutDir: true },
  test: {
    root: projet,
    environment: "node",
    include: ["tests/core/**/*.test.ts"],
  },
});
