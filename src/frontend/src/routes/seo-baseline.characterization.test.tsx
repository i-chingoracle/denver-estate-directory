import { Category } from "@/backend";
import {
  formatSaleDateRange,
  websiteHref,
  websiteLabel,
} from "@/lib/format";
import { createMockActor, makeListing, renderApp, sampleListings } from "@/test/harness";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Characterization of the existing directory and listing behavior that the
 * SEO/AEO upgrade must preserve.
 *
 * The accepted change adds per-route head metadata, JSON-LD, a sitemap, and
 * robots.txt. It intentionally changes how the app is *crawled*, not how it is
 * *browsed*, so these tests deliberately do NOT freeze the current absence of
 * canonical links, robots meta, JSON-LD, or discovery files — those are the
 * intended additions. They protect the observable behavior that must survive:
 *
 *   - the directory hero, filters, and listing grid render on the default
 *     route (the page the crawler HTML must still contain);
 *   - each card links to a stable `/listing/<id>` URL and clicking it opens
 *     that listing's detail page;
 *   - the website normalization the structured data will reuse keeps producing
 *     an absolute href and a protocol-stripped label;
 *   - the sale-date range the structured data will reuse keeps its semantics.
 *
 * The backend actor is a typed local mock, so this proves the frontend's
 * rendering and navigation contract, not the canister.
 */
describe("SEO upgrade baseline", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders the directory hero, filters, and listing grid on the default route", async () => {
    const actor = createMockActor({
      listListings: vi.fn(async () => sampleListings()),
    });

    renderApp("/", actor);

    // Hero copy and the search/filter controls are part of the page the
    // crawler HTML must contain.
    expect(
      await screen.findByRole("heading", {
        name: /Estate Sales & Services in the Denver Metro/i,
      }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("directory.search_input")).toBeInTheDocument();
    expect(
      screen.getByTestId("directory.filter.upcomingEstateSale"),
    ).toBeInTheDocument();

    // The full listing grid renders every seeded business name.
    expect(
      await screen.findByText("Mile High Estate Sales"),
    ).toBeInTheDocument();
    expect(screen.getByText("Cherry Creek Estate Sale")).toBeInTheDocument();
    expect(
      screen.getByText("Boulder Turnpike Estate Sale"),
    ).toBeInTheDocument();
  });

  it("links each directory card to a stable /listing/<id> URL", async () => {
    const actor = createMockActor({
      listListings: vi.fn(async () => sampleListings()),
    });

    renderApp("/", actor);
    await screen.findByText("Mile High Estate Sales");

    const card = screen.getByText("Mile High Estate Sales").closest("a");
    expect(card).not.toBeNull();
    // The id is the backend's own id, so the URL is stable and shareable.
    expect(card).toHaveAttribute("href", "/listing/1");
  });

  it("opens the clicked listing's detail page from the directory", async () => {
    const user = userEvent.setup();
    const listings = sampleListings();
    const actor = createMockActor({
      listListings: vi.fn(async () => listings),
      getListing: vi.fn(async (id) =>
        listings.find((listing) => listing.id === id) ?? null,
      ),
    });

    renderApp("/", actor);
    await screen.findByText("Cherry Creek Estate Sale");

    await user.click(screen.getByText("Cherry Creek Estate Sale"));

    // The detail route renders the clicked listing, not the first one.
    expect(
      await screen.findByRole("heading", { name: "Cherry Creek Estate Sale" }),
    ).toBeInTheDocument();
    expect(actor.getListing).toHaveBeenCalledWith(2n);
    expect(
      screen.getByText(/Three-day sale featuring mid-century furniture/),
    ).toBeInTheDocument();
  });

  it("normalizes a website into an absolute href and a protocol-stripped label", () => {
    // Structured data will reuse these helpers, so the display contract must
    // survive: a bare domain becomes https, an explicit scheme is preserved.
    expect(websiteHref("example.com")).toBe("https://example.com");
    expect(websiteHref("https://example.com")).toBe("https://example.com");
    expect(websiteHref("http://example.com")).toBe("http://example.com");
    expect(websiteHref("  ")).toBe("");

    expect(websiteLabel("https://example.com/")).toBe("example.com");
    expect(websiteLabel("http://example.com")).toBe("example.com");
  });

  it("renders a sale-date range with a start-only fallback", () => {
    // Structured data will reuse the range semantics: both dates render as a
    // range, a missing end falls back to the start, and no start is null.
    const range = formatSaleDateRange("2026-10-03", "2026-10-05");
    expect(range).not.toBeNull();
    expect(range).toContain("–");

    const startOnly = formatSaleDateRange("2026-10-03", undefined);
    expect(startOnly).not.toBeNull();
    expect(startOnly).not.toContain("–");

    expect(formatSaleDateRange(undefined, "2026-10-05")).toBeNull();
  });

  it("keeps the directory usable when a listing has no optional contact fields", async () => {
    const actor = createMockActor({
      listListings: vi.fn(async () => [
        makeListing({
          id: 9n,
          businessName: "Bare Minimum Estate Co",
          category: Category.estateSaleCompany,
          phone: undefined,
          email: undefined,
        }),
      ]),
    });

    renderApp("/", actor);

    expect(
      await screen.findByText("Bare Minimum Estate Co"),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByTestId("directory.result_count")).toHaveTextContent(
        "1 listing",
      );
    });
  });
});
