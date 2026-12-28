import { Category } from "@/backend";
import { applyJsonLd, applyRouteHead } from "@/lib/head";
import { renderDirectoryMarkup, renderListingMarkup } from "@/lib/prerender";
import {
  SITE_ORIGIN,
  absoluteUrl,
  adminHead,
  directoryHead,
  listingHead,
  listingPath,
  listingUrl,
} from "@/lib/seo";
import {
  buildBreadcrumbJsonLd,
  buildDirectoryJsonLd,
  buildListingJsonLd,
  buildListingJsonLdGraph,
  serializeJsonLd,
} from "@/lib/structured-data";
import { createMockActor, makeListing, renderApp, sampleListings } from "@/test/harness";
import { screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Cover for the SEO/AEO upgrade.
 *
 * The accepted change makes the app crawlable without JavaScript: per-route
 * head metadata, JSON-LD structured data, a prerendered directory and listing
 * body, a sitemap, and a robots.txt. This suite asserts the observable output
 * of those additions — the head tags the client applies, the structured data
 * the pages emit, the static markup the build writes, and the discovery files
 * served from `public/`.
 *
 * The backend actor is a typed local mock, so this proves the frontend's
 * rendering and metadata contract, not the canister. The prerender and sitemap
 * scripts are exercised through their pure exported helpers, not by running a
 * build.
 */

/**
 * Vitest runs with the frontend package as its working directory, so the
 * `public/` directory the build serves verbatim is reachable from there.
 */
const publicDir = resolve(process.cwd(), "public");

/** Read a file the build serves verbatim from `public/`. */
function readPublicFile(name: string): string {
  return readFileSync(resolve(publicDir, name), "utf8");
}

/** The JSON-LD nodes currently in the document head, parsed back from JSON. */
function readJsonLdNodes(): Array<Record<string, unknown>> {
  return Array.from(
    document.head.querySelectorAll<HTMLScriptElement>(
      'script[type="application/ld+json"]',
    ),
  ).map((script) => JSON.parse(script.textContent ?? "") as Record<string, unknown>);
}

describe("SEO/AEO cover", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    // The client head helpers mutate the shared jsdom document; reset the
    // managed tags so each test observes only its own route's output.
    document.head.innerHTML = "";
    document.title = "";
  });

  describe("per-route head metadata", () => {
    it("gives the directory a unique title, description, and canonical link", async () => {
      const actor = createMockActor({
        listListings: vi.fn(async () => sampleListings()),
      });

      renderApp("/", actor);
      await screen.findByText("Mile High Estate Sales");

      const head = directoryHead();
      await waitFor(() => {
        expect(document.title).toBe(head.title);
      });
      expect(
        document.head.querySelector('meta[name="description"]'),
      ).toHaveAttribute("content", head.description);
      expect(document.head.querySelector('link[rel="canonical"]')).toHaveAttribute(
        "href",
        `${SITE_ORIGIN}/`,
      );
    });

    it("gives a listing page a title and description naming that listing and a canonical to its own URL", async () => {
      const listing = makeListing({
        id: 7n,
        businessName: "Mile High Estate Sales",
        category: Category.estateSaleCompany,
        location: "Washington Park, Denver",
        shortDescription: "Full-service estate liquidation company.",
      });
      const actor = createMockActor({
        getListing: vi.fn(async () => listing),
      });

      renderApp("/listing/7", actor);
      await screen.findByRole("heading", { name: "Mile High Estate Sales" });

      await waitFor(() => {
        expect(document.title).toContain("Mile High Estate Sales");
      });
      expect(document.title).toContain("Washington Park, Denver");
      expect(
        document.head.querySelector('meta[name="description"]'),
      ).toHaveAttribute(
        "content",
        expect.stringContaining("Mile High Estate Sales"),
      );
      expect(document.head.querySelector('link[rel="canonical"]')).toHaveAttribute(
        "href",
        `${SITE_ORIGIN}/listing/7`,
      );
    });

    it("excludes the admin route from indexing with a robots meta policy", async () => {
      const actor = createMockActor();

      renderApp("/admin", actor);

      await waitFor(() => {
        expect(
          document.head.querySelector('meta[name="robots"]'),
        ).toHaveAttribute("content", "noindex, nofollow");
      });
      // The public routes are indexable, so the policy is route-specific.
      expect(directoryHead().robots).toBe("index, follow");
      expect(listingHead({
        id: 1n,
        businessName: "X",
        categoryLabel: "Estate Sale Company",
        location: "Denver",
        shortDescription: "y",
      }).robots).toBe("index, follow");
    });

    it("sets Open Graph and Twitter card tags matching the route content", async () => {
      const actor = createMockActor({
        listListings: vi.fn(async () => sampleListings()),
      });

      renderApp("/", actor);
      await screen.findByText("Mile High Estate Sales");

      const head = directoryHead();
      await waitFor(() => {
        expect(
          document.head.querySelector('meta[property="og:title"]'),
        ).toHaveAttribute("content", head.title);
      });
      expect(
        document.head.querySelector('meta[property="og:description"]'),
      ).toHaveAttribute("content", head.description);
      expect(
        document.head.querySelector('meta[property="og:type"]'),
      ).toHaveAttribute("content", "website");
      expect(
        document.head.querySelector('meta[property="og:url"]'),
      ).toHaveAttribute("content", `${SITE_ORIGIN}/`);
      expect(
        document.head.querySelector('meta[property="og:image"]'),
      ).toHaveAttribute("content", head.image);
      expect(
        document.head.querySelector('meta[name="twitter:card"]'),
      ).toHaveAttribute("content", "summary_large_image");
      expect(
        document.head.querySelector('meta[name="twitter:title"]'),
      ).toHaveAttribute("content", head.title);
      expect(
        document.head.querySelector('meta[name="twitter:image"]'),
      ).toHaveAttribute("content", head.image);
    });

    it("gives each route a distinct title and canonical so no two routes collide", () => {
      const directory = directoryHead();
      const listing = listingHead({
        id: 2n,
        businessName: "Cherry Creek Estate Sale",
        categoryLabel: "Upcoming Estate Sale",
        location: "Cherry Creek, Denver",
        shortDescription: "Three-day sale.",
      });
      const admin = adminHead();

      const titles = [directory.title, listing.title, admin.title];
      expect(new Set(titles).size).toBe(3);
      expect(new Set([directory.canonical, listing.canonical, admin.canonical]).size).toBe(3);
      expect(listing.canonical).toBe(`${SITE_ORIGIN}/listing/2`);
    });
  });

  describe("JSON-LD structured data", () => {
    it("describes the directory's listings as an ordered ItemList", () => {
      const listings = sampleListings();
      const node = buildDirectoryJsonLd(listings);

      expect(node["@type"]).toBe("ItemList");
      expect(node.numberOfItems).toBe(listings.length);
      expect(node.itemListOrder).toBe(
        "https://schema.org/ItemListOrderAscending",
      );

      const elements = node.itemListElement as Array<Record<string, unknown>>;
      expect(elements).toHaveLength(listings.length);
      elements.forEach((element, index) => {
        expect(element.position).toBe(index + 1);
        expect(element.name).toBe(listings[index].businessName);
        expect(element.url).toBe(`${SITE_ORIGIN}/listing/${listings[index].id}`);
      });
    });

    it("describes a business with its name, address, telephone, website, and sale dates", () => {
      const listing = makeListing({
        id: 2n,
        businessName: "Cherry Creek Estate Sale",
        category: Category.upcomingEstateSale,
        location: "Cherry Creek, Denver",
        website: "https://cherrycreekestatesale.com",
        phone: "303-555-0177",
        saleDate: "2026-10-03",
        saleEndDate: "2026-10-05",
      });

      const node = buildListingJsonLd(listing);

      expect(node.name).toBe("Cherry Creek Estate Sale");
      expect(node.url).toBe(`${SITE_ORIGIN}/listing/2`);
      expect(node.telephone).toBe("303-555-0177");
      expect(node.sameAs).toBe("https://cherrycreekestatesale.com");
      expect(node.startDate).toBe("2026-10-03");
      expect(node.endDate).toBe("2026-10-05");
      const address = node.address as Record<string, unknown>;
      expect(address.addressLocality).toBe("Cherry Creek, Denver");
    });

    it("emits a breadcrumb trail linking a listing back to the directory", () => {
      const listing = makeListing({ id: 5n, businessName: "Breadcrumb Co" });
      const node = buildBreadcrumbJsonLd(listing);

      expect(node["@type"]).toBe("BreadcrumbList");
      const items = node.itemListElement as Array<Record<string, unknown>>;
      expect(items).toHaveLength(2);
      expect(items[0]).toMatchObject({
        position: 1,
        name: "Directory",
        item: `${SITE_ORIGIN}/`,
      });
      expect(items[1]).toMatchObject({
        position: 2,
        name: "Breadcrumb Co",
        item: `${SITE_ORIGIN}/listing/5`,
      });
    });

    it("emits only information visible on the page and no deferred fields", () => {
      const listing = makeListing({
        id: 1n,
        businessName: "Mile High Estate Sales",
        category: Category.estateSaleCompany,
        location: "Washington Park, Denver",
        phone: "303-555-0142",
        email: "info@milehighestatesales.com",
      });

      const node = buildListingJsonLd(listing);
      const serialized = JSON.stringify(node);

      // The deferred fields must not appear anywhere in the payload.
      expect(serialized).not.toContain("aggregateRating");
      expect(serialized).not.toContain("review");
      expect(serialized).not.toContain("latitude");
      expect(serialized).not.toContain("longitude");
      expect(serialized).not.toContain("geo");
      // Every emitted value traces back to a rendered field.
      expect(node.name).toBe(listing.businessName);
      expect(node.description).toBe(listing.shortDescription);
      expect(node.email).toBe(listing.email);
    });

    it("escapes angle brackets so listing text cannot close the script element", () => {
      const serialized = serializeJsonLd({
        "@type": "LocalBusiness",
        name: "</script><script>alert(1)</script>",
      });

      expect(serialized).not.toContain("</script>");
      expect(serialized).toContain("\\u003c");
      // The escaped payload is still valid JSON that reads the original back.
      expect(JSON.parse(serialized).name).toBe(
        "</script><script>alert(1)</script>",
      );
    });

    it("injects the directory ItemList into the live document head", async () => {
      const listings = sampleListings();
      const actor = createMockActor({
        listListings: vi.fn(async () => listings),
      });

      renderApp("/", actor);
      await screen.findByText("Mile High Estate Sales");

      await waitFor(() => {
        const nodes = readJsonLdNodes();
        expect(nodes).toHaveLength(1);
        expect(nodes[0]["@type"]).toBe("ItemList");
        expect(nodes[0].numberOfItems).toBe(listings.length);
      });
    });

    it("injects the listing business and breadcrumb nodes into the live document head", async () => {
      const listing = makeListing({
        id: 7n,
        businessName: "Mile High Estate Sales",
        location: "Washington Park, Denver",
      });
      const actor = createMockActor({
        getListing: vi.fn(async () => listing),
      });

      renderApp("/listing/7", actor);
      await screen.findByRole("heading", { name: "Mile High Estate Sales" });

      await waitFor(() => {
        const nodes = readJsonLdNodes();
        expect(nodes).toHaveLength(2);
        expect(nodes[0].name).toBe("Mile High Estate Sales");
        expect(nodes[1]["@type"]).toBe("BreadcrumbList");
      });
    });

    it("replaces the previous route's JSON-LD on navigation instead of stacking it", () => {
      applyJsonLd([buildDirectoryJsonLd(sampleListings())]);
      expect(readJsonLdNodes()).toHaveLength(1);

      const listing = makeListing({ id: 7n, businessName: "Second Route Co" });
      applyJsonLd(buildListingJsonLdGraph(listing));

      const nodes = readJsonLdNodes();
      expect(nodes).toHaveLength(2);
      expect(nodes[0].name).toBe("Second Route Co");
      expect(nodes.some((node) => node["@type"] === "ItemList")).toBe(false);
    });
  });

  describe("prerendered static HTML", () => {
    it("renders the directory hero, filters, and every listing card into static markup", () => {
      const listings = sampleListings();
      const markup = renderDirectoryMarkup(listings);

      // The hero and the filter controls are part of the crawlable page.
      expect(markup).toContain("Estate Sales &amp; Services in the Denver Metro");
      expect(markup).toContain('data-ocid="directory.list"');
      // Every listing's business name appears without executing JavaScript.
      for (const listing of listings) {
        expect(markup).toContain(listing.businessName);
      }
      // Each card is a crawlable anchor to its stable listing URL.
      expect(markup).toContain('href="/listing/1"');
      expect(markup).toContain('href="/listing/2"');
      expect(markup).toContain('href="/listing/3"');
    });

    it("renders a listing's name, description, location, sale dates, and contact details into static markup", () => {
      const listing = makeListing({
        id: 2n,
        businessName: "Cherry Creek Estate Sale",
        category: Category.upcomingEstateSale,
        shortDescription: "Three-day sale featuring mid-century furniture.",
        location: "Cherry Creek, Denver",
        phone: "303-555-0177",
        email: "info@cherrycreekestatesale.com",
        saleDate: "2026-10-03",
        saleEndDate: "2026-10-05",
      });

      const markup = renderListingMarkup(listing);

      expect(markup).toContain("Cherry Creek Estate Sale");
      expect(markup).toContain("Three-day sale featuring mid-century furniture.");
      expect(markup).toContain("Cherry Creek, Denver");
      expect(markup).toContain("303-555-0177");
      expect(markup).toContain("info@cherrycreekestatesale.com");
      // The sale-date range is rendered, not just the raw ISO dates.
      expect(markup).toContain("Oct 3");
      expect(markup).toContain("Oct 5");
      // The detail page links back to the directory.
      expect(markup).toContain('href="/"');
    });
  });

  describe("discovery files", () => {
    it("serves a robots.txt that allows crawling, disallows /admin, and points to the sitemap", () => {
      const robots = readPublicFile("robots.txt");

      expect(robots).toMatch(/User-agent:\s*\*/);
      expect(robots).toMatch(/Allow:\s*\//);
      expect(robots).toMatch(/Disallow:\s*\/admin/);
      expect(robots).toMatch(
        /Sitemap:\s*https:\/\/[^\s]+\/sitemap\.xml/,
      );
    });

    it("serves a sitemap listing the directory URL and at least one listing URL with a lastmod", () => {
      const sitemap = readPublicFile("sitemap.xml");

      expect(sitemap).toContain("<urlset");
      expect(sitemap).toContain(`<loc>${SITE_ORIGIN}/</loc>`);
      expect(sitemap).toMatch(
        new RegExp(`<loc>${SITE_ORIGIN.replace(/\./g, "\\.")}/listing/\\d+</loc>`),
      );
      // Every entry carries a last-updated date.
      const lastmods = sitemap.match(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/g);
      const locs = sitemap.match(/<loc>/g);
      expect(lastmods).not.toBeNull();
      expect(lastmods?.length).toBe(locs?.length);
    });
  });

  describe("crawlable links and stable URLs", () => {
    it("exposes a stable absolute listing URL that resolves to the detail page", async () => {
      const listing = makeListing({ id: 4n, businessName: "Stable URL Co" });
      const actor = createMockActor({
        getListing: vi.fn(async () => listing),
      });

      // The canonical URL's path is the route the app actually serves.
      expect(listingPath(4n)).toBe("/listing/4");
      expect(listingUrl(4n)).toBe(`${SITE_ORIGIN}/listing/4`);
      expect(absoluteUrl("/listing/4")).toBe(listingUrl(4n));

      renderApp(listingPath(4n), actor);
      expect(
        await screen.findByRole("heading", { name: "Stable URL Co" }),
      ).toBeInTheDocument();
      expect(actor.getListing).toHaveBeenCalledWith(4n);
    });

    it("links every directory card to its listing page", async () => {
      const listings = sampleListings();
      const actor = createMockActor({
        listListings: vi.fn(async () => listings),
      });

      renderApp("/", actor);
      await screen.findByText("Mile High Estate Sales");

      const card = screen.getByText("Mile High Estate Sales").closest("a");
      expect(card).toHaveAttribute("href", "/listing/1");
    });

    it("links a listing detail page back to the directory, closing the crawl loop", async () => {
      const listing = makeListing({
        id: 1n,
        businessName: "Mile High Estate Sales",
      });
      const actor = createMockActor({
        getListing: vi.fn(async () => listing),
      });

      renderApp("/listing/1", actor);
      expect(
        await screen.findByRole("heading", { name: "Mile High Estate Sales" }),
      ).toBeInTheDocument();
      expect(screen.getByTestId("listing.back_link")).toHaveAttribute("href", "/");
    });
  });

  describe("head application helpers", () => {
    it("creates the managed tags once and updates them in place on re-application", () => {
      applyRouteHead(directoryHead());
      const firstCanonical = document.head.querySelector('link[rel="canonical"]');

      applyRouteHead(
        listingHead({
          id: 9n,
          businessName: "Updated Co",
          categoryLabel: "Estate Sale Company",
          location: "Denver",
          shortDescription: "Updated.",
        }),
      );

      expect(document.head.querySelectorAll('link[rel="canonical"]')).toHaveLength(1);
      expect(document.head.querySelector('link[rel="canonical"]')).toBe(
        firstCanonical,
      );
      expect(document.head.querySelector('link[rel="canonical"]')).toHaveAttribute(
        "href",
        `${SITE_ORIGIN}/listing/9`,
      );
      expect(document.title).toContain("Updated Co");
    });
  });
});
