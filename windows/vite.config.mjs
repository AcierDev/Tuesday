import { defineConfig } from "vite";

export default defineConfig({
  root: "ui",
  base: "./",
  esbuild: { jsx: "automatic", jsxImportSource: "preact" },
  build: { outDir: "../screens", emptyOutDir: true, target: "chrome140" },
});
