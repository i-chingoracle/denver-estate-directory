/**
 * Server-side rendering entry for the build-time prerender step.
 *
 * This module is loaded by `scripts/prerender.mjs` through Vite's SSR module
 * loader, so it can import the app's real TSX components and render them with
 * `react-dom/server`. The output is static markup that the prerender script
 * injects into the built HTML shell, giving crawlers and AI answer engines the
 * directory and listing content without executing JavaScript.
 *
 * The client bundle replaces this markup on mount, so it only has to be
 * accurate and crawlable — not hydratable. That is why the components are
 * rendered with explicit `href` values instead of router-aware `Link`s.
 */

import { ListingCard } from "@/components/ListingCard";
import { ListingDetail } from "@/components/ListingDetail";
import { categoryLabel, toListingDisplay } from "@/lib/format";
import {
  type RouteHead,
  adminHead,
  directoryHead,
  listingHead,
} from "@/lib/seo";
import {
  buildDirectoryJsonLd,
  buildListingJsonLdGraph,
  serializeJsonLd,
} from "@/lib/structured-data";
import type { ListingView } from "@/types/listing";
import { renderToStaticMarkup } from "react-dom/server";

/** Escape a value for safe interpolation into an HTML attribute. */
function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Render a route's head metadata as an HTML string of `<title>`, `<meta>`, and
 * `<link>` tags.
 *
 * The prerender script replaces the shell's default head block with this
 * markup, so crawlers that do not execute JavaScript see the correct per-route
 * title, description, canonical URL, Open Graph and Twitter tags, and robots
 * policy. The values come from `lib/seo`, the same builders the client uses, so
 * the static and hydrated heads cannot drift apart.
 */
export function renderHeadTags(head: RouteHead): string {
  const metaTags: Array<[string, string, string]> = [
    ["name", "description", head.description],
    ["name", "robots", head.robots],
    ["property", "og:title", head.title],
    ["property", "og:description", head.description],
    ["property", "og:type", head.ogType],
    ["property", "og:url", head.canonical],
    ["property", "og:image", head.image],
    ["property", "og:image:alt", head.imageAlt],
    ["name", "twitter:card", "summary_large_image"],
    ["name", "twitter:title", head.title],
    ["name", "twitter:description", head.description],
    ["name", "twitter:image", head.image],
  ];

  const tags = metaTags
    .map(
      ([attribute, key, content]) =>
        `<meta ${attribute}="${key}" content="${escapeAttribute(content)}" />`,
    )
    .join("\n    ");

  return [
    `<title>${escapeAttribute(head.title)}</title>`,
    tags,
    `<link rel="canonical" href="${escapeAttribute(head.canonical)}" />`,
  ].join("\n    ");
}

/** The head markup for the public directory route. */
export function renderDirectoryHead(): string {
  return renderHeadTags(directoryHead());
}

/** The head markup for a single listing detail route. */
export function renderListingHead(listing: ListingView): string {
  return renderHeadTags(
    listingHead({
      id: listing.id,
      businessName: listing.businessName,
      categoryLabel: categoryLabel(listing.category),
      location: listing.location,
      shortDescription: listing.shortDescription,
    }),
  );
}

/** The head markup for the private admin route, which is excluded from search. */
export function renderAdminHead(): string {
  return renderHeadTags(adminHead());
}

/**
 * A `<script type="application/ld+json">` element as a markup string.
 *
 * The payload is serialized by `serializeJsonLd`, which escapes `<`, so the
 * JSON cannot close the script element early. `renderToStaticMarkup` is not
 * used here because React escapes the JSON body into invalid JSON-LD.
 */
function jsonLdScript(node: Record<string, unknown>): string {
  return `<script type="application/ld+json">${serializeJsonLd(node)}</script>`;
}

/** The directory page's `ItemList` structured data as a script element. */
export function renderDirectoryJsonLd(listings: ListingView[]): string {
  return jsonLdScript(buildDirectoryJsonLd(listings));
}

/** A listing page's business and breadcrumb structured data as script elements. */
export function renderListingJsonLd(listing: ListingView): string {
  return buildListingJsonLdGraph(listing).map(jsonLdScript).join("");
}

/** The directory hero, filters, and full listing grid as static markup. */
export function renderDirectoryMarkup(listings: ListingView[]): string {
  const cards = listings
    .map((listing) => toListingDisplay(listing))
    .map((listing, index) =>
      renderToStaticMarkup(
        <ListingCard
          listing={listing}
          index={index}
          href={`/listing/${listing.id.toString()}`}
        />,
      ),
    )
    .join("");

  const count = listings.length;
  const countLabel = `${count} ${count === 1 ? "listing" : "listings"}`;

  // The grid is composed as a markup string rather than nested JSX so the
  // already-rendered card HTML can be concatenated directly. `renderToStaticMarkup`
  // escapes every value it renders, and the card markup comes from the same
  // component the client uses, so no untrusted content reaches the output.
  const gridMarkup = `<div data-ocid="directory.list" class="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">${cards}</div>`;

  const sectionMarkup = renderToStaticMarkup(
    <section data-ocid="directory.page" className="w-full">
      <div className="border-b border-border bg-muted/40 paper-grain">
        <div className="mx-auto w-full max-w-6xl px-4 py-16 text-center md:px-8 md:py-24">
          <p className="label-eyebrow">Denver Metro Directory</p>
          <h1 className="mx-auto mt-4 max-w-3xl text-balance font-display text-4xl font-semibold tracking-tight text-foreground md:text-6xl">
            Estate Sales &amp; Services in the Denver Metro
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-base text-muted-foreground">
            Browse trusted estate sale companies and upcoming sales across
            Denver, Colorado — no account needed.
          </p>
        </div>
      </div>

      <div className="mx-auto w-full max-w-6xl px-4 py-12 md:px-8 md:py-16">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
            All listings
          </h2>
          <p
            data-ocid="directory.result_count"
            className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground"
          >
            {countLabel}
          </p>
        </div>

        <div className="mt-8" data-prerender-grid="" />
      </div>
    </section>,
  );

  return sectionMarkup.replace(
    '<div class="mt-8" data-prerender-grid=""></div>',
    `<div class="mt-8">${gridMarkup}</div>`,
  );
}

/** A single listing's detail content as static markup. */
export function renderListingMarkup(listing: ListingView): string {
  return renderToStaticMarkup(
    <section
      data-ocid="listing.page"
      className="mx-auto w-full max-w-3xl px-4 py-12 md:px-8 md:py-16"
    >
      <ListingDetail listing={listing} backHref="/" />
    </section>,
  );
}
