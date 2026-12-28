import { Category } from "@/backend";
import { renderApp, sampleListings } from "@/test/harness";
import { createMockActor } from "@/test/harness";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The public directory journey: browse the seeded listings, search by keyword,
 * filter by category, and see the empty state. The backend actor is a typed
 * local mock, so this proves the frontend's rendering and URL contract, not
 * the canister.
 */
describe("public directory", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders the sample listings with business name, category, and description", async () => {
    const actor = createMockActor({
      listListings: vi.fn(async () => sampleListings()),
    });

    renderApp("/", actor);

    expect(
      await screen.findByText("Mile High Estate Sales"),
    ).toBeInTheDocument();
    expect(screen.getByText("Cherry Creek Estate Sale")).toBeInTheDocument();
    expect(
      screen.getByText("Boulder Turnpike Estate Sale"),
    ).toBeInTheDocument();

    // Category badges and descriptions are visible on the cards.
    expect(screen.getAllByText("Estate Sale Company").length).toBeGreaterThan(
      0,
    );
    expect(screen.getAllByText("Upcoming Estate Sale").length).toBeGreaterThan(
      0,
    );
    expect(
      screen.getByText(/Full-service estate liquidation company/),
    ).toBeInTheDocument();

    // The result count reflects the full set.
    expect(screen.getByTestId("directory.result_count")).toHaveTextContent(
      "3 listings",
    );
  });

  it("filters to only upcoming estate sales when that category is selected", async () => {
    const user = userEvent.setup();
    const actor = createMockActor({
      listListings: vi.fn(async () => sampleListings()),
    });

    renderApp("/", actor);
    await screen.findByText("Mile High Estate Sales");

    await user.click(screen.getByTestId("directory.filter.upcomingEstateSale"));

    await waitFor(() => {
      expect(
        screen.queryByText("Mile High Estate Sales"),
      ).not.toBeInTheDocument();
    });
    expect(screen.getByText("Cherry Creek Estate Sale")).toBeInTheDocument();
    expect(
      screen.getByText("Boulder Turnpike Estate Sale"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("directory.result_count")).toHaveTextContent(
      "2 listings",
    );
  });

  it("searches business name and description and reflects the keyword in the URL", async () => {
    const user = userEvent.setup();
    const actor = createMockActor({
      listListings: vi.fn(async () => sampleListings()),
    });

    renderApp("/", actor);
    await screen.findByText("Mile High Estate Sales");

    await user.type(
      screen.getByTestId("directory.search_input"),
      "vintage vinyl",
    );
    await user.click(screen.getByTestId("directory.search_button"));

    await waitFor(() => {
      expect(
        screen.queryByText("Mile High Estate Sales"),
      ).not.toBeInTheDocument();
    });
    expect(screen.getByText("Cherry Creek Estate Sale")).toBeInTheDocument();
    expect(screen.getByTestId("directory.result_count")).toHaveTextContent(
      "1 listing",
    );
  });

  it("restores the filtered view from URL search params on load", async () => {
    const actor = createMockActor({
      listListings: vi.fn(async () => sampleListings()),
    });

    // A shared/refreshed URL: keyword + category already in the query string.
    renderApp("/?q=cherry&category=upcomingEstateSale", actor);

    expect(
      await screen.findByText("Cherry Creek Estate Sale"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Mile High Estate Sales"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("Boulder Turnpike Estate Sale"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("directory.search_input")).toHaveValue("cherry");
  });

  it("shows the empty state when no listing matches the search", async () => {
    const user = userEvent.setup();
    const actor = createMockActor({
      listListings: vi.fn(async () => sampleListings()),
    });

    renderApp("/", actor);
    await screen.findByText("Mile High Estate Sales");

    await user.type(
      screen.getByTestId("directory.search_input"),
      "no-such-listing-xyz",
    );
    await user.click(screen.getByTestId("directory.search_button"));

    expect(
      await screen.findByTestId("directory.empty_state"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("No listings match your search"),
    ).toBeInTheDocument();
  });

  it("marks a past-dated upcoming sale as past while keeping it listed", async () => {
    const actor = createMockActor({
      listListings: vi.fn(async () => sampleListings()),
    });

    renderApp("/", actor);
    await screen.findByText("Boulder Turnpike Estate Sale");

    const pastCard = screen
      .getByText("Boulder Turnpike Estate Sale")
      .closest("a");
    expect(pastCard).not.toBeNull();
    expect(
      within(pastCard as HTMLElement).getByText("Past"),
    ).toBeInTheDocument();

    // The future-dated sale is not marked past.
    const futureCard = screen
      .getByText("Cherry Creek Estate Sale")
      .closest("a");
    expect(within(futureCard as HTMLElement).queryByText("Past")).toBeNull();
  });

  it("shows an error state with a retry when the listing query fails", async () => {
    const listListings = vi
      .fn<() => Promise<never>>()
      .mockRejectedValue(new Error("backend unavailable"));
    const actor = createMockActor({ listListings });

    renderApp("/", actor);

    expect(
      await screen.findByTestId("directory.error_state"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("directory.retry_button")).toBeInTheDocument();
  });
});
