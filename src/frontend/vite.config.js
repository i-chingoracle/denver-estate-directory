import { spawnSync } from "node:child_process";
import { fileURLToPath, URL } from "url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import environment from "vite-plugin-environment";

const ii_url =
  process.env.DFX_NETWORK === "local"
    ? `http://uqzsh-gqaaa-aaaaq-qaada-cai.localhost:8081/authorize`
    : `https://id.ai/authorize`;

process.env.II_URL = process.env.II_URL || ii_url;

/**
 * Regenerates `public/sitemap.xml` from the backend's public `listListings`
 * query before each build and dev-server start. The generator degrades to a
 * directory-only sitemap when the backend is unreachable, so it never fails
 * the build.
 */
function sitemapPlugin() {
  const generate = () => {
    const result = spawnSync(
      process.execPath,
      [fileURLToPath(new URL("./scripts/generate-sitemap.mjs", import.meta.url))],
      { stdio: "inherit" },
    );
    if (result.status !== 0) {
      console.warn("[sitemap] generator exited non-zero; keeping existing file");
    }
  };
  return {
    name: "caffeine-sitemap",
    buildStart() {
      generate();
    },
    configureServer() {
      generate();
    },
  };
}

export default defineConfig({
  logLevel: "error",
  build: {
    emptyOutDir: true,
    sourcemap: false,
    minify: false,
  },
  optimizeDeps: {
    esbuildOptions: {
      define: {
        global: "globalThis",
      },
    },
  },
  server: {
    proxy: {
      "/api": {
        target: "http://127.0.0.1:4943",
        changeOrigin: true,
      },
    },
  },
  plugins: [
    environment("all", { prefix: "CANISTER_" }),
    environment("all", { prefix: "DFX_" }),
    environment(["II_URL"]),
    sitemapPlugin(),
    react(),
  ],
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
    dedupe: ["@icp-sdk/core"]
  },
});
