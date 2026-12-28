#!/usr/bin/env node
/**
 * Build-time prerender step.
 *
 * The app is a client-rendered SPA, so the HTML Vite emits is an empty shell.
 * Crawlers and AI answer engines that do not execute JavaScript would see no
 * listings at all. This script closes that gap: after `vite build`, it fetches
 * the real listings from the backend's anonymous `listListings` query, renders
 * the directory and every listing detail page to static markup with the app's
 * own React components, and writes that markup into the built HTML files.
 *
 * Output:
 *   dist/index.html                 — directory hero, filters, full grid
 *   dist/listing/<id>/index.html    — that listing's detail content
 *
 * The client bundle replaces this markup on mount, so the app stays fully
 * interactive; the static HTML exists purely so the content is crawlable.
 *
 * The backend is treated as best-effort: if it is unreachable or unconfigured,
 * the script still writes the shell and exits 0. A missing backend must never
 * fail the frontend build.
 *
 * Configuration (first match wins):
 *   - SITE_ORIGIN / VITE_SITE_ORIGIN  — absolute origin for canonical URLs
 *   - CANISTER_ID_BACKEND             — backend canister id
 *   - env.json (backend_canister_id)  — runtime config fallback
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const frontendRoot = resolve(__dirname, "..");
const distDir = resolve(frontendRoot, "dist");
const shellPath = resolve(distDir, "index.html");
const envJsonPath = resolve(frontendRoot, "env.json");

const DEFAULT_ORIGIN = "https://denver-estate-directory-s8a.caffeine.xyz";
const LOCAL_HOST = "http://127.0.0.1:4943";

function readEnvJson() {
  try {
    if (!existsSync(envJsonPath)) return {};
    return JSON.parse(readFileSync(envJsonPath, "utf8"));
  } catch {
    return {};
  }
}

function resolveOrigin() {
  const configured =
    process.env.SITE_ORIGIN ||
    process.env.VITE_SITE_ORIGIN ||
    process.env.PUBLIC_SITE_ORIGIN;
  const origin = (configured || DEFAULT_ORIGIN).trim().replace(/\/+$/, "");
  return origin || DEFAULT_ORIGIN;
}

function resolveCanisterId(envJson) {
  const fromEnv = process.env.CANISTER_ID_BACKEND;
  if (fromEnv && fromEnv !== "undefined") return fromEnv;
  const fromJson = envJson.backend_canister_id;
  if (fromJson && fromJson !== "undefined") return fromJson;
  return null;
}

/**
 * Discover the backend canister id from the deployed app's `env.json` when the
 * build environment does not provide one. The deployed origin is the same one
 * the sitemap uses, so both agree on which canister the app talks to.
 */
async function discoverCanisterId(origin) {
  try {
    const response = await fetch(`${origin}/env.json`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return null;
    const config = await response.json();
    const id = config?.backend_canister_id;
    return id && id !== "undefined" ? id : null;
  } catch {
    return null;
  }
}

function resolveHost(envJson) {
  if (process.env.DFX_NETWORK === "local") return LOCAL_HOST;
  const fromJson = envJson.backend_host;
  if (fromJson && fromJson !== "undefined") return fromJson;
  return "https://icp-api.io";
}

/** Unwrap a Candid `opt` value (`[]` or `[value]`) into `undefined` or the value. */
function unwrapOption(value) {
  if (Array.isArray(value)) return value.length === 0 ? undefined : value[0];
  return value ?? undefined;
}

/** Map a Candid category variant onto the app's `Category` string value. */
function normalizeCategory(category) {
  if (category && typeof category === "object") {
    if ("estateSaleCompany" in category) return "estateSaleCompany";
    if ("upcomingEstateSale" in category) return "upcomingEstateSale";
  }
  return category;
}

/**
 * Normalize a raw Candid `ListingView` into the shape the app's components
 * expect. Calling the IDL factory directly returns Candid option arrays
 * (`[]` / `[value]`) and variant objects, whereas the generated `Backend`
 * wrapper converts them to `undefined` and string enum values.
 */
function normalizeListing(raw) {
  return {
    id: raw.id,
    businessName: raw.businessName,
    category: normalizeCategory(raw.category),
    shortDescription: raw.shortDescription,
    website: raw.website,
    phone: unwrapOption(raw.phone),
    email: unwrapOption(raw.email),
    location: raw.location,
    saleDate: unwrapOption(raw.saleDate),
    saleEndDate: unwrapOption(raw.saleEndDate),
    isPast: raw.isPast,
    createdAt: raw.createdAt,
  };
}

/** Fetch every public listing through the backend's anonymous query. */
async function fetchListings(canisterId, host) {
  const { HttpAgent, Actor } = await import("@icp-sdk/core/agent");
  const { idlFactory } = await import(
    resolve(frontendRoot, "src/declarations/backend.did.js")
  );

  const agent = await HttpAgent.create({ host });
  const actor = Actor.createActor(idlFactory, { agent, canisterId });
  const listings = await actor.listListings();
  return Array.isArray(listings) ? listings.map(normalizeListing) : [];
}

/**
 * Load the app's SSR render module through Vite so the real TSX components and
 * the `@` alias resolve exactly as they do in the client build.
 */
async function loadRenderer() {
  const { createServer } = await import("vite");
  const server = await createServer({
    root: frontendRoot,
    logLevel: "error",
    server: { middlewareMode: true, hmr: false },
    appType: "custom",
  });
  try {
    const mod = await server.ssrLoadModule("/src/lib/prerender.tsx");
    return { mod, server };
  } catch (error) {
    await server.close();
    throw error;
  }
}

/** Replace the empty `#root` in the built shell with prerendered markup. */
function injectIntoShell(shell, markup) {
  const rootPattern = /<div id="root">\s*<\/div>/;
  if (rootPattern.test(shell)) {
    return shell.replace(rootPattern, `<div id="root">${markup}</div>`);
  }
  // Fallback: append the markup inside the body if the shell shape changed.
  return shell.replace("</body>", `<div id="root">${markup}</div></body>`);
}

/**
 * Insert JSON-LD script elements into the shell's `<head>`.
 *
 * The markup is produced by the app's own serializer, which escapes `<`, so it
 * is safe to place verbatim. Any pre-existing JSON-LD block is replaced so a
 * rebuild never stacks duplicate structured data.
 */
function injectJsonLd(shell, scripts) {
  if (!scripts) return shell;
  const withoutExisting = shell.replace(
    /<script type="application\/ld\+json">[\s\S]*?<\/script>/g,
    "",
  );
  return withoutExisting.replace("</head>", `${scripts}</head>`);
}

/**
 * Replace the shell's managed head block with a route's own head markup.
 *
 * The shell's head is delimited by the `<!--seo:start-->` / `<!--seo:end-->`
 * markers in `index.html`. Everything between them is the default metadata the
 * prerender step owns, so a route's title, description, canonical, Open Graph,
 * Twitter, and robots tags replace it wholesale. The markers themselves are
 * preserved so a rebuild stays idempotent.
 */
function applyHead(shell, headMarkup) {
  if (!headMarkup) return shell;
  const managed = /<!--seo:start-->[\s\S]*?<!--seo:end-->/;
  if (managed.test(shell)) {
    return shell.replace(
      managed,
      `<!--seo:start-->\n    ${headMarkup}\n    <!--seo:end-->`,
    );
  }
  // Fallback: swap the title and append the remaining tags before `</head>`.
  return shell.replace("</head>", `    ${headMarkup}\n  </head>`);
}

async function main() {
  if (!existsSync(shellPath)) {
    console.warn("[prerender] dist/index.html not found; skipping prerender");
    return;
  }

  const shell = readFileSync(shellPath, "utf8");
  const envJson = readEnvJson();
  const origin = resolveOrigin();
  let canisterId = resolveCanisterId(envJson);
  const host = resolveHost(envJson);

  if (!canisterId) {
    canisterId = await discoverCanisterId(origin);
    if (canisterId) {
      console.log(`[prerender] discovered backend ${canisterId} from ${origin}`);
    }
  }

  let listings = [];
  if (canisterId) {
    try {
      listings = await fetchListings(canisterId, host);
    } catch (error) {
      console.warn(
        `[prerender] backend unreachable (${error?.message ?? error}); writing shell only`,
      );
    }
  } else {
    console.warn(
      "[prerender] no backend canister id configured; writing shell only",
    );
  }

  let renderer = null;
  try {
    renderer = await loadRenderer();
  } catch (error) {
    console.warn(
      `[prerender] could not load renderer (${error?.message ?? error}); writing shell only`,
    );
  }

  try {
    if (renderer) {
      // The admin route is owner-only and has no public content, so it is
      // written with a noindex robots policy and no prerendered body. It does
      // not depend on the backend, so it is written even when listings fail.
      const adminDir = resolve(distDir, "admin");
      mkdirSync(adminDir, { recursive: true });
      writeFileSync(
        resolve(adminDir, "index.html"),
        applyHead(shell, renderer.mod.renderAdminHead()),
        "utf8",
      );
    }

    if (renderer && listings.length > 0) {
      const directoryMarkup = renderer.mod.renderDirectoryMarkup(listings);
      const directoryJsonLd = renderer.mod.renderDirectoryJsonLd(listings);
      const directoryShell = applyHead(shell, renderer.mod.renderDirectoryHead());
      writeFileSync(
        shellPath,
        injectJsonLd(
          injectIntoShell(directoryShell, directoryMarkup),
          directoryJsonLd,
        ),
        "utf8",
      );

      for (const listing of listings) {
        const listingShell = applyHead(
          shell,
          renderer.mod.renderListingHead(listing),
        );
        const markup = renderer.mod.renderListingMarkup(listing);
        const listingJsonLd = renderer.mod.renderListingJsonLd(listing);
        const listingDir = resolve(distDir, "listing", String(listing.id));
        mkdirSync(listingDir, { recursive: true });
        writeFileSync(
          resolve(listingDir, "index.html"),
          injectJsonLd(injectIntoShell(listingShell, markup), listingJsonLd),
          "utf8",
        );
      }

      console.log(
        `[prerender] wrote directory + ${listings.length} listing pages from backend ${canisterId}`,
      );
    } else {
      // Keep the shell valid even when there is nothing to prerender, but still
      // give the directory its own head metadata.
      const directoryShell = renderer
        ? applyHead(shell, renderer.mod.renderDirectoryHead())
        : shell;
      writeFileSync(shellPath, directoryShell, "utf8");
      console.log("[prerender] wrote shell only");
    }
  } finally {
    if (renderer) await renderer.server.close();
  }
}

main().catch((error) => {
  // Never fail the build: the client-rendered shell is still a valid app.
  console.warn(`[prerender] unexpected error (${error?.message ?? error})`);
});
