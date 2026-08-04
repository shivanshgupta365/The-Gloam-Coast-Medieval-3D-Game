import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const desktopRoot = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(desktopRoot, "..");

export default defineConfig({
  root: desktopRoot,
  base: "./",
  publicDir: resolve(projectRoot, "public"),
  plugins: [react()],
  resolve: {
    alias: {
      "@": projectRoot,
    },
  },
  css: {
    postcss: resolve(projectRoot, "postcss.config.mjs"),
  },
  build: {
    outDir: resolve(projectRoot, "dist-desktop"),
    emptyOutDir: true,
    sourcemap: false,
    target: "safari17",
    assetsInlineLimit: 0,
  },
  clearScreen: false,
});
