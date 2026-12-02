/// <reference types="vitest/config" />
import { defineConfig } from "vite";

export default defineConfig({
  /* chemins relatifs : le même build marche sur https://mustangshoei.github.io/NotrePlacard/ et en local */
  base: "./",
  server: { port: 5173, strictPort: true, host: "localhost" },
  preview: { port: 4173, strictPort: true, host: "localhost" },
  build: { outDir: "dist", emptyOutDir: true },
  test: {
    environment: "node",
    include: ["tests/core/**/*.test.ts"],
  },
});
