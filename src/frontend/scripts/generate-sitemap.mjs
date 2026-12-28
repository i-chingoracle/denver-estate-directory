#!/usr/bin/env node
/**
 * Build-time sitemap generator.
 *
 * Enumerates the app's real public URLs — the directory root plus every
 * listing detail page — by calling the backend's anonymous `listListings`
 * query, then writes `public/sitemap.xml` so the file is served at
 * `/sitemap.xml` alongside the built assets.
 *
 * The backend is treated as best-effort: if it is unreachable, unconfigured,
 * or returns an unexpected shape, the generator still writes a valid sitemap
 * containing the directory URL and exits 0. A missing backend must never fail
 * the frontend build.
 *
 * Configuration (first match wins):
 *   - SITE_ORIGIN / VITE_SITE_ORIGIN  — absolute origin for URLs
 *   - CANISTER_ID_BACKEND             — backend canister id
 *   - env.json (backend_canister_id)  — runtime config fallback
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const frontendRoot = resolve(__dirname, "..");
const publicDir = resolve(frontendRoot, "public");
const sitemapPath = resolve(publicDir, "sitemap.xml");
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
 * the sitemap uses, so both agree on which canister the app talks to. This
 * mirrors the prerender step so the sitemap enumerates the same listings the
 * prerender writes pages for.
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
  const fromEnv = process.env.DFX_NETWORK === "local" ? LOCAL_HOST : null;
  if (fromEnv) return fromEnv;
  const fromJson = envJson.backend_host;
  if (fromJson && fromJson !== "undefined") return fromJson;
  return "https://icp-api.io";
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Normalize any date-ish value to a `YYYY-MM-DD` string, or null. */
function toDateOnly(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

/**
 * A listing's last-updated date. The backend exposes `createdAt` (nanosecond
 * bigint) and optional sale dates; prefer the most recent signal available.
 */
function listingLastMod(listing) {
  const candidates = [];
  if (typeof listing.createdAt === "bigint") {
    candidates.push(new Date(Number(listing.createdAt / 1_000_000n)));
  } else if (listing.createdAt != null) {
    candidates.push(new Date(Number(listing.createdAt) / 1_000_000));
  }
  if (listing.saleEndDate) candidates.push(new Date(listing.saleEndDate));
  if (listing.saleDate) candidates.push(new Date(listing.saleDate));

  const valid = candidates.filter((d) => !Number.isNaN(d.getTime()));
  if (valid.length === 0) return null;
  return toDateOnly(new Date(Math.max(...valid.map((d) => d.getTime()))));
}

async function fetchListings(canisterId, host) {
  const { HttpAgent, Actor } = await import("@icp-sdk/core/agent");
  const { idlFactory } = await import(
    resolve(frontendRoot, "src/declarations/backend.did.js")
  );

  const agent = await HttpAgent.create({ host });
  const actor = Actor.createActor(idlFactory, { agent, canisterId });
  const listings = await actor.listListings();
  return Array.isArray(listings) ? listings : [];
}

function renderSitemap(origin, listings) {
  const today = toDateOnly(new Date());
  const entries = [
    { loc: `${origin}/`, lastmod: today },
    ...listings.map((listing) => ({
      loc: `${origin}/listing/${String(listing.id)}`,
      lastmod: listingLastMod(listing) ?? today,
    })),
  ];

  const body = entries
    .map(
      ({ loc, lastmod }) =>
        `  <url>\n    <loc>${escapeXml(loc)}</loc>\n    <lastmod>${lastmod}</lastmod>\n  </url>`,
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

async function main() {
  const envJson = readEnvJson();
  const origin = resolveOrigin();
  let canisterId = resolveCanisterId(envJson);
  const host = resolveHost(envJson);

  if (!canisterId) {
    canisterId = await discoverCanisterId(origin);
    if (canisterId) {
      console.log(`[sitemap] discovered backend ${canisterId} from ${origin}`);
    }
  }

  let listings = [];
  if (canisterId) {
    try {
      listings = await fetchListings(canisterId, host);
      console.log(
        `[sitemap] wrote ${listings.length + 1} URLs from backend ${canisterId}`,
      );
    } catch (error) {
      console.warn(
        `[sitemap] backend unreachable (${error?.message ?? error}); writing directory-only sitemap`,
      );
    }
  } else {
    console.warn(
      "[sitemap] no backend canister id configured; writing directory-only sitemap",
    );
  }

  writeFileSync(sitemapPath, renderSitemap(origin, listings), "utf8");
}

export { renderSitemap, listingLastMod, resolveOrigin, resolveCanisterId };

// Only run when executed directly, so the pure helpers stay importable.
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((error) => {
    // Never fail the build: fall back to a directory-only sitemap.
    console.warn(`[sitemap] unexpected error (${error?.message ?? error})`);
    try {
      writeFileSync(sitemapPath, renderSitemap(resolveOrigin(), []), "utf8");
    } catch {
      // Nothing more we can do; the build proceeds without a fresh sitemap.
    }
  });
}
