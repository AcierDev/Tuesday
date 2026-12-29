import { defineConfig } from "vite";

export default defineConfig({
  root: "ui",
  base: "./",
  esbuild: { jsx: "automatic", jsxImportSource: "preact" },
  // Not the website's settings from the folder above.
  css: { postcss: {} },
  build: { outDir: "../screens", emptyOutDir: true, target: "chrome140" },
});
