/**
 * JSON-LD structured data for the directory and each listing.
 *
 * This module is isomorphic: the build-time prerender step bakes the output
 * into `dist/index.html` and `dist/listing/<id>/index.html` so crawlers and AI
 * answer engines that do not execute JavaScript still see it, and the client
 * injects the same payload after hydration.
 *
 * Every field is derived from data the page already renders. The app has no
 * latitude/longitude and no review or rating data, so none is emitted.
 */

import { Category } from "@/backend";
import { categoryLabel, websiteHref } from "@/lib/format";
import { absoluteUrl, directoryUrl, listingUrl } from "@/lib/seo";
import type { ListingView } from "@/types/listing";

/** A JSON-LD node. Values are JSON-serializable by construction. */
export type JsonLdNode = Record<string, unknown>;

const SITE_NAME = "Mile High Ledger";
const DIRECTORY_NAME = "Mile High Ledger — Denver Estate Sale Directory";
const DIRECTORY_DESCRIPTION =
  "Browse estate sale companies and upcoming estate sales across the Denver metro area.";

/**
 * Serialize a JSON-LD node for embedding in a `<script type="application/ld+json">`.
 *
 * `<` is escaped to `\u003c` so listing text containing `</script>` or angle
 * brackets cannot terminate the script element early. The result stays valid
 * JSON, so parsers read the original characters back.
 */
export function serializeJsonLd(node: JsonLdNode): string {
  return JSON.stringify(node).replace(/</g, "\\u003c");
}

/** The directory page's `ItemList` of every listing, in display order. */
export function buildDirectoryJsonLd(listings: ListingView[]): JsonLdNode {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: DIRECTORY_NAME,
    description: DIRECTORY_DESCRIPTION,
    url: directoryUrl(),
    numberOfItems: listings.length,
    itemListOrder: "https://schema.org/ItemListOrderAscending",
    itemListElement: listings.map((listing, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: listing.businessName,
      url: listingUrl(listing.id),
    })),
  };
}

/** The breadcrumb trail from the directory to a single listing. */
export function buildBreadcrumbJsonLd(listing: ListingView): JsonLdNode {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Directory",
        item: directoryUrl(),
      },
      {
        "@type": "ListItem",
        position: 2,
        name: listing.businessName,
        item: listingUrl(listing.id),
      },
    ],
  };
}

/**
 * The listing page's primary node.
 *
 * An estate sale company is described as a `LocalBusiness`; an upcoming estate
 * sale is described as an `Event` with its dates, since the sale itself is the
 * thing being announced. Both carry the same visible contact and location data.
 */
export function buildListingJsonLd(listing: ListingView): JsonLdNode {
  const url = listingUrl(listing.id);
  const href = websiteHref(listing.website);
  const isUpcoming = listing.category === Category.upcomingEstateSale;

  const node: JsonLdNode = {
    "@context": "https://schema.org",
    "@type": isUpcoming ? "Event" : "LocalBusiness",
    name: listing.businessName,
    description: listing.shortDescription,
    url,
    address: {
      "@type": "PostalAddress",
      addressLocality: listing.location,
      addressRegion: "CO",
      addressCountry: "US",
    },
  };

  if (href) node.sameAs = href;
  if (listing.phone) node.telephone = listing.phone;
  if (listing.email) node.email = listing.email;

  if (isUpcoming) {
    node.eventAttendanceMode = "https://schema.org/OfflineEventAttendanceMode";
    node.eventStatus = listing.isPast
      ? "https://schema.org/EventScheduled"
      : "https://schema.org/EventScheduled";
    if (listing.saleDate) node.startDate = listing.saleDate;
    if (listing.saleEndDate) node.endDate = listing.saleEndDate;
    node.location = {
      "@type": "Place",
      name: listing.location,
      address: {
        "@type": "PostalAddress",
        addressLocality: listing.location,
        addressRegion: "CO",
        addressCountry: "US",
      },
    };
    node.organizer = {
      "@type": "Organization",
      name: SITE_NAME,
      url: directoryUrl(),
    };
  } else {
    node.areaServed = { "@type": "City", name: "Denver" };
    node.knowsAbout = categoryLabel(listing.category);
  }

  return node;
}

/** Every JSON-LD node a listing page emits, in document order. */
export function buildListingJsonLdGraph(listing: ListingView): JsonLdNode[] {
  return [buildListingJsonLd(listing), buildBreadcrumbJsonLd(listing)];
}

/** The absolute URL a listing's structured data points at. */
export function listingStructuredDataUrl(id: bigint | string): string {
  return absoluteUrl(`/listing/${String(id)}`);
}
