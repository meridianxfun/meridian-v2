import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

function inlineCssPlugin(): Plugin {
  return {
    name: "inline-css",
    enforce: "post",
    generateBundle(_, bundle) {
      const htmlAsset = bundle["index.html"];
      if (!htmlAsset || htmlAsset.type !== "asset" || typeof htmlAsset.source !== "string") {
        return;
      }
      let html = htmlAsset.source;
      for (const [fileName, chunk] of Object.entries(bundle)) {
        if (fileName.endsWith(".css") && chunk.type === "asset" && typeof chunk.source === "string") {
          const escaped = fileName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const linkRe = new RegExp(`<link[^>]*href=["']/?${escaped}["'][^>]*>`, "i");
          if (linkRe.test(html)) {
            html = html.replace(linkRe, `<style>${chunk.source}</style>`);
            delete bundle[fileName];
          }
        }
      }
      htmlAsset.source = html;
    },
  };
}

export default defineConfig({
  plugins: [react(), inlineCssPlugin()],
  server: {
    port: 5173,
    host: true,
  },
});
