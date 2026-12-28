import { defineConfig } from "vitest/config";
import { fileURLToPath, URL } from "url";

/**
 * Vitest configuration for the frontend suite. The `@` and `declarations`
 * aliases mirror `vite.config.js` so tests import the same modules the app
 * does. The DOM environment is supplied by the `test` script's
 * `--environment jsdom` flag, so it is not repeated here.
 */
export default defineConfig({
  resolve: {
    alias: [
      {
        find: "declarations",
        replacement: fileURLToPath(new URL("../declarations", import.meta.url)),
      },
      {
        find: "@",
        replacement: fileURLToPath(new URL("./src", import.meta.url)),
      },
    ],
  },
  test: {
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    exclude: ["node_modules/**", "dist/**"],
    // The sandbox sets thread-count env vars that conflict with Vitest's
    // defaults; pinning the pool and its bounds keeps the run deterministic.
    pool: "threads",
    poolOptions: {
      threads: {
        minThreads: 1,
        maxThreads: 1,
      },
    },
  },
});
