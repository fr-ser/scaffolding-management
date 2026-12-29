import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import fs from "node:fs";
import path from "node:path";
import { URL, fileURLToPath } from "node:url";
import { type Plugin, type ResolvedConfig, defineConfig } from "vite";

// The PNGs in public/ are placeholders: production builds leave them out and the server keeps
// the real ones (see deployment/README.md, "Images"). Other modes (test, development) keep them.
function excludePlaceholderImages(): Plugin {
  let config: ResolvedConfig;
  return {
    name: "exclude-placeholder-images",
    apply: "build",
    configResolved(resolvedConfig) {
      config = resolvedConfig;
    },
    closeBundle() {
      if (config.mode !== "production" || !config.publicDir) return;
      const outDir = path.resolve(config.root, config.build.outDir);
      for (const fileName of fs.readdirSync(config.publicDir)) {
        if (fileName.endsWith(".png")) {
          fs.rmSync(path.join(outDir, fileName), { force: true });
        }
      }
    },
  };
}

// <https://vitejs.dev/config/>
export default defineConfig(() => {
  return {
    envDir: "../",
    plugins: [vue(), tailwindcss(), excludePlaceholderImages()],
    resolve: {
      alias: {
        "@/global": fileURLToPath(new URL("../backend/src/global", import.meta.url)),
        "decimal.js": fileURLToPath(
          new URL("./node_modules/decimal.js/decimal.mjs", import.meta.url),
        ),
        "@": fileURLToPath(new URL("./src", import.meta.url)),
      },
    },

    server: {
      port: 5173,
      fs: {
        allow: [
          fileURLToPath(new URL(".", import.meta.url)),
          fileURLToPath(new URL("../backend/src/global", import.meta.url)),
        ],
      },
      proxy: {
        // proxy requests with the API path to the server
        ["/api"]: new URL("http://localhost:3001").origin,
        // where AI assistants find out how to log in
        ["/.well-known"]: new URL("http://localhost:3001").origin,
      },
    },

    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes("node_modules")) {
              if (id.includes("@primeuix")) {
                return "vendor-primeuix";
              }
              if (id.includes("primevue")) {
                return "vendor-primevue";
              }
              return "vendor";
            }
          },
        },
      },
    },
  };
});
