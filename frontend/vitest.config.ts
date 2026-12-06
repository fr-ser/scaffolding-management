import viteConfig from "./vite.config.ts";
import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig, mergeConfig } from "vitest/config";

export default defineConfig((configEnv) =>
  mergeConfig(
    viteConfig(configEnv),
    defineConfig({
      test: {
        environment: "jsdom",
        exclude: [...configDefaults.exclude, "e2e/**"],
        root: fileURLToPath(new URL("./", import.meta.url)),
        setupFiles: ["src/__tests__/vitest.setup.ts"],
        clearMocks: true,
        onConsoleLog(log) {
          // PrimeVue 5 warns on every plugin install without a license key; irrelevant in tests.
          if (log.includes("[PrimeUI] PrimeUI license is not configured.")) return false;
          // shallowMount stubs render props onto `<x-stub>` custom elements and Vue tries to set
          // read-only DOM properties like `scrollHeight` or `prefix` on them. Pure test-utils noise.
          if (/Failed setting prop "\w+" on <[\w-]+-stub>/.test(log)) return false;
        },
      },
    }),
  ),
);
