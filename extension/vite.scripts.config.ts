import { defineConfig } from "vite";
import { resolve } from "path";

// Builds Chrome MV3 service worker (background.js), content.js, and inpage.js as self-contained scripts
const target = process.env.SCRIPT_TARGET || "background";

const entryMap: Record<string, string> = {
  background: resolve(__dirname, "src/background.ts"),
  content: resolve(__dirname, "src/content.ts"),
  inpage: resolve(__dirname, "src/inpage.ts"),
};

export default defineConfig({
  build: {
    outDir: "dist",
    emptyOutDir: false,
    lib: {
      entry: entryMap[target],
      name: `Meridian_${target}`,
      formats: [target === "background" ? "es" : "iife"],
      fileName: () => `${target}.js`,
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
