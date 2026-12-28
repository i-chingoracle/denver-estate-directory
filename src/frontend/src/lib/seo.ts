/**
 * Shared, isomorphic SEO helpers.
 *
 * These run in two places: the browser bundle (for canonical/absolute URLs) and
 * the Node prerender step (for the static HTML written into `dist/`). Keep this
 * module free of DOM and React imports so both can use it.
 */

/**
 * The app's public origin. The deployed default matches the sitemap generator
 * so every absolute URL in the app agrees with `sitemap.xml`. Overridable at
 * build time through the same environment variables the sitemap uses.
 */
export const SITE_ORIGIN = (
  (typeof process !== "undefined" &&
    (process.env.SITE_ORIGIN ||
      process.env.VITE_SITE_ORIGIN ||
      process.env.PUBLIC_SITE_ORIGIN)) ||
  "https://denver-estate-directory-s8a.caffeine.xyz"
)
  .trim()
  .replace(/\/+$/, "");

/** The canonical, shareable path for a listing detail page. */
export function listingPath(id: bigint | string): string {
  return `/listing/${String(id)}`;
}

/** Turn an app-relative path into an absolute URL on the public origin. */
export function absoluteUrl(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${SITE_ORIGIN}${normalized}`;
}

/** The canonical, absolute URL for a listing detail page. */
export function listingUrl(id: bigint | string): string {
  return absoluteUrl(listingPath(id));
}

/** The canonical, absolute URL for the directory root. */
export function directoryUrl(): string {
  return absoluteUrl("/");
}

/**
 * Resolve the origin the app is actually served from at runtime, falling back
 * to the build-time origin when `window` is unavailable (prerender, tests).
 */
export function currentOrigin(): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin;
  }
  return SITE_ORIGIN;
}

/** The default social share image, kept identical to the static shell. */
export const SHARE_IMAGE_URL = "https://caffeine.ai/imgs/share-logo.jpeg";

/** The app name used as the title suffix on every route. */
export const SITE_NAME = "Mile High Ledger";

/**
 * The complete head metadata for one route. Every field is a plain string so
 * the same value can be written into the static HTML by the prerender step and
 * applied to `document.head` in the browser.
 */
export interface RouteHead {
  title: string;
  description: string;
  canonical: string;
  ogType: "website" | "article";
  image: string;
  imageAlt: string;
  /** `noindex, nofollow` on private routes; `index, follow` on public ones. */
  robots: string;
}

/** Head metadata for the public directory at `/`. */
export function directoryHead(): RouteHead {
  return {
    title: `${SITE_NAME} — Denver Estate Sale Directory`,
    description:
      "Browse estate sale companies and upcoming estate sales across the Denver metro area, including Denver, Aurora, Lakewood, and Boulder.",
    canonical: directoryUrl(),
    ogType: "website",
    image: SHARE_IMAGE_URL,
    imageAlt: "Mile High Ledger — Denver estate sale directory",
    robots: "index, follow",
  };
}

/**
 * Head metadata for a listing detail page. The title and description name the
 * specific business, its category, and its location so a search result or link
 * preview is meaningful on its own.
 */
export function listingHead(listing: {
  id: bigint | string;
  businessName: string;
  categoryLabel: string;
  location: string;
  shortDescription: string;
}): RouteHead {
  const title = `${listing.businessName} — ${listing.categoryLabel} in ${listing.location} | ${SITE_NAME}`;
  const article = /^[aeiou]/i.test(listing.categoryLabel) ? "an" : "a";
  const description = `${listing.businessName} is ${article} ${listing.categoryLabel.toLowerCase()} serving ${listing.location}. ${listing.shortDescription}`;
  return {
    title,
    description,
    canonical: listingUrl(listing.id),
    ogType: "article",
    image: SHARE_IMAGE_URL,
    imageAlt: `${listing.businessName} — ${listing.categoryLabel} in ${listing.location}`,
    robots: "index, follow",
  };
}

/**
 * Head metadata for the private admin area. The admin route is excluded from
 * search indexing because it is an owner-only tool with no public content.
 */
export function adminHead(): RouteHead {
  return {
    title: `Admin — Manage Listings | ${SITE_NAME}`,
    description:
      "Owner-only tools for adding and maintaining estate sale listings in the Mile High Ledger Denver metro directory.",
    canonical: absoluteUrl("/admin"),
    ogType: "website",
    image: SHARE_IMAGE_URL,
    imageAlt: "Mile High Ledger admin",
    robots: "noindex, nofollow",
  };
}
