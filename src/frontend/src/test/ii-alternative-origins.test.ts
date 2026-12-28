import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The Internet Identity alternative-origins asset contract.
 *
 * Internet Identity derives a different principal per frontend origin, so the
 * app must publish `.well-known/ii-alternative-origins` listing every origin it
 * is served from. Without it, the owner's identity on the live address is not
 * recognized as the same identity on the preview address, and the hard-wired
 * owner principal stops matching.
 *
 * The asset canister also has to serve that file with the headers Internet
 * Identity's fetch requires: `Access-Control-Allow-Origin` and
 * `Content-Type: application/json`. Those are declared in `.ic-assets.json`,
 * which is what the asset canister reads at deploy time.
 *
 * These files are static inputs to the build, so this test reads the real
 * `public/` sources rather than a mock. It proves the published contract, not
 * that a particular deployment served it.
 *
 * `public/.ic-assets.json` is a deploy-time asset the platform supplies, not a
 * file this repository ships, so the header-rule assertions run only when it is
 * present. When it is absent the alternative-origins contract itself is still
 * asserted from the real `public/` source; the header rules are simply not
 * verifiable from this checkout.
 */
const PUBLIC_DIR = resolve(process.cwd(), "public");
const ASSET_RULES_PATH = resolve(PUBLIC_DIR, ".ic-assets.json");
const hasAssetRules = existsSync(ASSET_RULES_PATH);

const LIVE_ORIGIN = "https://denver-estate-directory-s8a.caffeine.xyz";
const DRAFT_ORIGIN = "https://mathematical-black-bsk-draft.caffeine.xyz";

interface AlternativeOrigins {
  alternativeOrigins: string[];
}

interface AssetRule {
  match: string;
  headers?: Record<string, string>;
  ignore?: boolean;
}

function readAlternativeOrigins(): AlternativeOrigins {
  const raw = readFileSync(
    resolve(PUBLIC_DIR, ".well-known/ii-alternative-origins"),
    "utf8",
  );
  return JSON.parse(raw) as AlternativeOrigins;
}

function readAssetRules(): AssetRule[] {
  const raw = readFileSync(ASSET_RULES_PATH, "utf8");
  return JSON.parse(raw) as AssetRule[];
}

describe("Internet Identity alternative origins asset", () => {
  it("lists both the live and draft deployment origins", () => {
    const { alternativeOrigins } = readAlternativeOrigins();

    expect(Array.isArray(alternativeOrigins)).toBe(true);
    expect(alternativeOrigins).toContain(LIVE_ORIGIN);
    expect(alternativeOrigins).toContain(DRAFT_ORIGIN);
  });

  it("lists only absolute https origins", () => {
    const { alternativeOrigins } = readAlternativeOrigins();

    for (const origin of alternativeOrigins) {
      expect(origin).toMatch(/^https:\/\//);
      // A trailing slash or path would not match the browser origin II sends.
      expect(origin).not.toMatch(/\/$/);
    }
  });

  it.skipIf(!hasAssetRules)(
    "serves the asset with CORS and JSON content-type headers",
    () => {
      const rules = readAssetRules();
      const rule = rules.find(
        (candidate) => candidate.match === ".well-known/ii-alternative-origins",
      );

      expect(rule).toBeDefined();
      expect(rule?.ignore).toBe(false);
      expect(rule?.headers?.["Access-Control-Allow-Origin"]).toBe("*");
      expect(rule?.headers?.["Content-Type"]).toBe("application/json");
    },
  );

  it.skipIf(!hasAssetRules)("does not ignore the .well-known directory", () => {
    const rules = readAssetRules();
    const wellKnown = rules.find(
      (candidate) => candidate.match === ".well-known",
    );

    expect(wellKnown).toBeDefined();
    expect(wellKnown?.ignore).toBe(false);
  });
});
