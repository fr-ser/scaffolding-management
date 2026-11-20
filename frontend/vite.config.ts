import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { URL, fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// <https://vitejs.dev/config/>
export default defineConfig(() => {
  return {
    envDir: "../",
    plugins: [vue(), tailwindcss()],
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
