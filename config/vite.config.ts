/// <reference types="vitest/config" />
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const projet = fileURLToPath(new URL("..", import.meta.url));

export default defineConfig({
  /* la page d'entrée vit dans src/ (src/index.html) */
  root: projet + "src",
  /* chemins relatifs : le même build marche sur https://mustangshoei.github.io/NotrePlacard/ et en local */
  base: "./",
  publicDir: false,
  server: { port: 5173, strictPort: true, host: "localhost", fs: { allow: [projet] } },
  preview: { port: 4173, strictPort: true, host: "localhost" },
  build: { outDir: projet + "dist", emptyOutDir: true },
  test: {
    root: projet,
    environment: "node",
    include: ["tests/core/**/*.test.ts"],
  },
});
