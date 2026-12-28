import { Category } from "@/backend";
import { createMockActor, makeListing, renderApp } from "@/test/harness";
import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

/**
 * The listing detail journey: opening a card shows the full description,
 * website link, contact details, location, and the past marker.
 */
describe("listing detail", () => {
  it("shows the full detail view with website link and contact details", async () => {
    const listing = makeListing({
      id: 7n,
      businessName: "Mile High Estate Sales",
      category: Category.estateSaleCompany,
      shortDescription:
        "Full-service estate liquidation company serving Denver, Aurora, and Lakewood.",
      website: "https://milehighestatesales.com",
      phone: "303-555-0142",
      email: "info@milehighestatesales.com",
      location: "Washington Park, Denver",
    });
    const actor = createMockActor({
      getListing: vi.fn(async () => listing),
    });

    renderApp("/listing/7", actor);

    expect(
      await screen.findByRole("heading", { name: "Mile High Estate Sales" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Full-service estate liquidation company/),
    ).toBeInTheDocument();

    const website = screen.getByTestId("listing.website_link");
    expect(website).toHaveAttribute("href", "https://milehighestatesales.com");

    expect(screen.getByTestId("listing.phone_link")).toHaveTextContent(
      "303-555-0142",
    );
    expect(screen.getByTestId("listing.email_link")).toHaveTextContent(
      "info@milehighestatesales.com",
    );
    expect(screen.getByText("Washington Park, Denver")).toBeInTheDocument();
  });

  it("marks a past-dated upcoming sale as past in the detail view", async () => {
    const listing = makeListing({
      id: 3n,
      businessName: "Boulder Turnpike Estate Sale",
      category: Category.upcomingEstateSale,
      saleDate: "2026-08-22",
      isPast: true,
    });
    const actor = createMockActor({
      getListing: vi.fn(async () => listing),
    });

    renderApp("/listing/3", actor);

    expect(
      await screen.findByRole("heading", {
        name: "Boulder Turnpike Estate Sale",
      }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("listing.past_badge")).toHaveTextContent("Past");
    expect(screen.getByTestId("listing.sale_date")).toBeInTheDocument();
  });

  it("shows a not-found state for an unknown listing id", async () => {
    const actor = createMockActor({
      getListing: vi.fn(async () => null),
    });

    renderApp("/listing/999", actor);

    expect(
      await screen.findByTestId("listing.not_found_state"),
    ).toBeInTheDocument();
  });

  it("shows an error state when the detail query fails", async () => {
    const actor = createMockActor({
      getListing: vi.fn(async () => {
        throw new Error("backend unavailable");
      }),
    });

    renderApp("/listing/7", actor);

    expect(
      await screen.findByTestId("listing.error_state"),
    ).toBeInTheDocument();
  });
});
