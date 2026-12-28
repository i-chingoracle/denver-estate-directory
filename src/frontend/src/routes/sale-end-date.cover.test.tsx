import { Category } from "@/backend";
import type { ListingInput, ListingView } from "@/backend";
import {
  emptyListingForm,
  formToInput,
  formatSaleDateRange,
  listingToForm,
  toListingDisplay,
  validateListingForm,
} from "@/lib/format";
import { createMockActor, makeListing, renderApp } from "@/test/harness";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Current-change coverage for the optional sale END date on `Upcoming Estate
 * Sale` listings. The existing sale date is now the start date, and the end
 * date is only meaningful for that category.
 *
 * The backend actor is a typed local mock, so this proves the frontend's
 * rendering, transformation, validation, and call contract — not the canister.
 * The canister's own end-date validation and persistence are exercised by the
 * PocketIC lane.
 */
const authState = {
  principalId: null as string | null,
  isAuthenticated: false,
  isInitializing: false,
  isLoggingIn: false,
  isLoginError: false,
  loginError: null as unknown,
  signIn: vi.fn(),
  signOut: vi.fn(),
};

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => authState,
}));

function setAuth(overrides: Partial<typeof authState>) {
  Object.assign(authState, {
    principalId: null,
    isAuthenticated: false,
    isInitializing: false,
    isLoggingIn: false,
    isLoginError: false,
    loginError: null,
    signIn: vi.fn(),
    signOut: vi.fn(),
    ...overrides,
  });
}

/** A fully valid upcoming-sale form with the given date range. */
function upcomingForm(start: string, end: string) {
  const form = emptyListingForm(Category.upcomingEstateSale);
  form.businessName = "Cherry Creek Estate Sale";
  form.shortDescription = "A three-day sale.";
  form.website = "https://cherrycreekestatesale.com";
  form.location = "Cherry Creek, Denver";
  form.saleDate = start;
  form.saleEndDate = end;
  return form;
}

describe("sale end date", () => {
  beforeEach(() => {
    setAuth({});
  });

  describe("range formatting", () => {
    it("renders both dates when an end date is present", () => {
      const label = formatSaleDateRange("2026-10-03", "2026-10-05");
      expect(label).not.toBeNull();
      // Both the start and end day appear in the range label.
      expect(label).toContain("Oct 3");
      expect(label).toContain("Oct 5");
      expect(label).toContain("–");
    });

    it("falls back to the start date alone when the end date is missing", () => {
      const startOnly = formatSaleDateRange("2026-10-03", undefined);
      expect(startOnly).not.toBeNull();
      expect(startOnly).toContain("Oct 3");
      expect(startOnly).not.toContain("–");
    });

    it("collapses an end date equal to the start date to a single day", () => {
      const sameDay = formatSaleDateRange("2026-10-03", "2026-10-03");
      expect(sameDay).toBe(formatSaleDateRange("2026-10-03", undefined));
    });

    it("returns null when there is no start date", () => {
      expect(formatSaleDateRange(undefined, "2026-10-05")).toBeNull();
      expect(formatSaleDateRange(undefined, undefined)).toBeNull();
    });
  });

  describe("display and form mapping", () => {
    it("carries the end date through the display mapping", () => {
      const listing = makeListing({
        id: 2n,
        category: Category.upcomingEstateSale,
        saleDate: "2026-10-03",
        saleEndDate: "2026-10-05",
      });

      const display = toListingDisplay(listing);

      expect(display.saleEndDateInput).toBe("2026-10-05");
      expect(display.saleDateRangeLabel).toContain("Oct 5");
    });

    it("leaves the end date empty when the listing has none", () => {
      const listing = makeListing({
        id: 2n,
        category: Category.upcomingEstateSale,
        saleDate: "2026-10-03",
      });

      const display = toListingDisplay(listing);

      expect(display.saleEndDateInput).toBe("");
      expect(display.saleDateRangeLabel).toBe(display.saleDateLabel);
    });

    it("round-trips the end date from a listing into the form and back to input", () => {
      const listing = makeListing({
        id: 2n,
        category: Category.upcomingEstateSale,
        saleDate: "2026-10-03",
        saleEndDate: "2026-10-05",
      });

      const form = listingToForm(listing);
      expect(form.saleEndDate).toBe("2026-10-05");

      const input = formToInput(form);
      expect(input.saleEndDate).toBe("2026-10-05");
    });

    it("drops a blank end date from the backend input", () => {
      const form = upcomingForm("2026-10-03", "   ");

      const input = formToInput(form);

      expect(input.saleEndDate).toBeUndefined();
    });
  });

  describe("end-date validation", () => {
    it("rejects an end date earlier than the start date", () => {
      const form = upcomingForm("2026-10-05", "2026-10-03");

      expect(validateListingForm(form)).toBe(
        "The sale end date must be on or after the sale start date.",
      );
    });

    it("accepts an end date equal to the start date", () => {
      expect(
        validateListingForm(upcomingForm("2026-10-03", "2026-10-03")),
      ).toBeNull();
    });

    it("accepts an end date after the start date", () => {
      expect(
        validateListingForm(upcomingForm("2026-10-03", "2026-10-05")),
      ).toBeNull();
    });

    it("accepts an upcoming sale with only a start date", () => {
      expect(validateListingForm(upcomingForm("2026-10-03", ""))).toBeNull();
    });

    it("rejects a malformed end date", () => {
      const form = upcomingForm("2026-10-03", "not-a-date");

      expect(validateListingForm(form)).toBe(
        "Enter the sale end date as a valid calendar date.",
      );
    });

    it("does not require any date for an estate sale company", () => {
      const form = emptyListingForm(Category.estateSaleCompany);
      form.businessName = "Mile High Estate Sales";
      form.shortDescription = "Full-service liquidation.";
      form.website = "https://milehighestatesales.com";
      form.location = "Washington Park, Denver";

      // A company form carries no dates at all, so the date rules never apply.
      expect(form.saleDate).toBe("");
      expect(form.saleEndDate).toBe("");
      expect(validateListingForm(form)).toBeNull();
    });
  });

  describe("admin form date fields", () => {
    it("shows start and end date inputs for the upcoming category only", async () => {
      const user = userEvent.setup();
      setAuth({ isAuthenticated: true, principalId: "owner-principal" });
      const upcoming = makeListing({
        id: 2n,
        businessName: "Cherry Creek Estate Sale",
        category: Category.upcomingEstateSale,
        saleDate: "2026-10-03",
        saleEndDate: "2026-10-05",
      });
      const company = makeListing({
        id: 1n,
        businessName: "Mile High Estate Sales",
        category: Category.estateSaleCompany,
      });
      const actor = createMockActor({
        isCallerAdmin: vi.fn(async () => true),
        listListings: vi.fn(async () => [upcoming, company]),
      });

      renderApp("/admin", actor);
      await screen.findByText("Cherry Creek Estate Sale");

      // A company listing loaded into the form has no date fields at all.
      await user.click(
        screen.getByTestId("admin.listings_table.edit_button.2"),
      );
      await waitFor(() => {
        expect(
          screen.getByTestId("admin.form.business_name_input"),
        ).toHaveValue("Mile High Estate Sales");
      });
      expect(
        screen.queryByTestId("admin.form.sale_date_input"),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId("admin.form.sale_end_date_input"),
      ).not.toBeInTheDocument();

      // An upcoming listing reveals both, pre-filled with the stored values.
      await user.click(
        screen.getByTestId("admin.listings_table.edit_button.1"),
      );
      const startInput = await screen.findByTestId(
        "admin.form.sale_date_input",
      );
      const endInput = await screen.findByTestId(
        "admin.form.sale_end_date_input",
      );
      await waitFor(() => {
        expect(startInput).toHaveValue("2026-10-03");
        expect(endInput).toHaveValue("2026-10-05");
      });
      // The end input is bounded below by the start date.
      expect(endInput).toHaveAttribute("min", "2026-10-03");
    });

    it("creates an upcoming sale with a start and end date and sends both", async () => {
      const user = userEvent.setup();
      setAuth({ isAuthenticated: true, principalId: "owner-principal" });
      const created = makeListing({
        id: 42n,
        businessName: "Cherry Creek Estate Sale",
        category: Category.upcomingEstateSale,
        saleDate: "2026-10-03",
        saleEndDate: "2026-10-05",
      });
      const createListing = vi.fn(async (_input: ListingInput) => ({
        __kind__: "ok" as const,
        ok: created,
      }));
      const actor = createMockActor({
        isCallerAdmin: vi.fn(async () => true),
        listListings: vi.fn(async () => []),
        createListing,
      });

      renderApp("/admin", actor);
      await screen.findByTestId("admin.form");

      // Switch the category to upcoming so the date fields appear.
      await user.click(screen.getByTestId("admin.form.category_select"));
      await user.click(
        await screen.findByRole("option", { name: "Upcoming Estate Sale" }),
      );
      await user.type(
        screen.getByTestId("admin.form.business_name_input"),
        "Cherry Creek Estate Sale",
      );
      await user.type(
        screen.getByTestId("admin.form.location_input"),
        "Cherry Creek, Denver",
      );
      await user.type(
        screen.getByTestId("admin.form.description_textarea"),
        "A three-day sale.",
      );
      await user.type(
        screen.getByTestId("admin.form.website_input"),
        "https://cherrycreekestatesale.com",
      );
      await user.type(
        screen.getByTestId("admin.form.sale_date_input"),
        "2026-10-03",
      );
      await user.type(
        screen.getByTestId("admin.form.sale_end_date_input"),
        "2026-10-05",
      );
      await user.click(screen.getByTestId("admin.form.submit_button"));

      await waitFor(() => {
        expect(createListing).toHaveBeenCalledTimes(1);
      });
      expect(createListing).toHaveBeenCalledWith(
        expect.objectContaining({
          category: Category.upcomingEstateSale,
          saleDate: "2026-10-03",
          saleEndDate: "2026-10-05",
        }),
      );
      expect(
        await screen.findByTestId("admin.form.success_state"),
      ).toHaveTextContent("Added Cherry Creek Estate Sale to the directory.");
    });

    it("creates an upcoming sale with only a start date and omits the end date", async () => {
      const user = userEvent.setup();
      setAuth({ isAuthenticated: true, principalId: "owner-principal" });
      const created = makeListing({
        id: 43n,
        businessName: "Single Day Sale",
        category: Category.upcomingEstateSale,
        saleDate: "2026-10-03",
      });
      const createListing = vi.fn(async (_input: ListingInput) => ({
        __kind__: "ok" as const,
        ok: created,
      }));
      const actor = createMockActor({
        isCallerAdmin: vi.fn(async () => true),
        listListings: vi.fn(async () => []),
        createListing,
      });

      renderApp("/admin", actor);
      await screen.findByTestId("admin.form");

      await user.click(screen.getByTestId("admin.form.category_select"));
      await user.click(
        await screen.findByRole("option", { name: "Upcoming Estate Sale" }),
      );
      await user.type(
        screen.getByTestId("admin.form.business_name_input"),
        "Single Day Sale",
      );
      await user.type(
        screen.getByTestId("admin.form.location_input"),
        "Baker, Denver",
      );
      await user.type(
        screen.getByTestId("admin.form.description_textarea"),
        "A one-day sale.",
      );
      await user.type(
        screen.getByTestId("admin.form.website_input"),
        "https://singledaysale.com",
      );
      await user.type(
        screen.getByTestId("admin.form.sale_date_input"),
        "2026-10-03",
      );
      await user.click(screen.getByTestId("admin.form.submit_button"));

      await waitFor(() => {
        expect(createListing).toHaveBeenCalledTimes(1);
      });
      const input = createListing.mock.calls[0][0];
      expect(input.saleDate).toBe("2026-10-03");
      expect(input.saleEndDate).toBeUndefined();
    });

    it("clears the sale dates when the category switches away from upcoming", async () => {
      // Regression guard: a draft that had upcoming dates must not leak them
      // onto an Estate Sale Company listing when the category is switched.
      const user = userEvent.setup();
      setAuth({ isAuthenticated: true, principalId: "owner-principal" });
      const createListing = vi.fn(async (_input: ListingInput) => ({
        __kind__: "ok" as const,
        ok: makeListing({ id: 44n, businessName: "Mile High Estate Sales" }),
      }));
      const actor = createMockActor({
        isCallerAdmin: vi.fn(async () => true),
        listListings: vi.fn(async () => []),
        createListing,
      });

      renderApp("/admin", actor);
      await screen.findByTestId("admin.form");

      // Fill an upcoming sale with a range, then switch to the company category.
      await user.click(screen.getByTestId("admin.form.category_select"));
      await user.click(
        await screen.findByRole("option", { name: "Upcoming Estate Sale" }),
      );
      await user.type(
        screen.getByTestId("admin.form.sale_date_input"),
        "2026-10-03",
      );
      await user.type(
        screen.getByTestId("admin.form.sale_end_date_input"),
        "2026-10-05",
      );

      await user.click(screen.getByTestId("admin.form.category_select"));
      await user.click(
        await screen.findByRole("option", { name: "Estate Sale Company" }),
      );

      // The date fields are gone, and the hidden values were cleared.
      expect(
        screen.queryByTestId("admin.form.sale_date_input"),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId("admin.form.sale_end_date_input"),
      ).not.toBeInTheDocument();

      await user.type(
        screen.getByTestId("admin.form.business_name_input"),
        "Mile High Estate Sales",
      );
      await user.type(
        screen.getByTestId("admin.form.location_input"),
        "Washington Park, Denver",
      );
      await user.type(
        screen.getByTestId("admin.form.description_textarea"),
        "Full-service liquidation.",
      );
      await user.type(
        screen.getByTestId("admin.form.website_input"),
        "https://milehighestatesales.com",
      );
      await user.click(screen.getByTestId("admin.form.submit_button"));

      await waitFor(() => {
        expect(createListing).toHaveBeenCalledTimes(1);
      });
      const input = createListing.mock.calls[0][0];
      expect(input.category).toBe(Category.estateSaleCompany);
      expect(input.saleDate).toBeUndefined();
      expect(input.saleEndDate).toBeUndefined();
    });

    it("blocks an end date earlier than the start date and never calls the backend", async () => {
      const user = userEvent.setup();
      setAuth({ isAuthenticated: true, principalId: "owner-principal" });
      const upcoming = makeListing({
        id: 2n,
        businessName: "Cherry Creek Estate Sale",
        category: Category.upcomingEstateSale,
        saleDate: "2026-10-05",
        saleEndDate: "2026-10-06",
      });
      const updateListing = vi.fn(
        async (_id: bigint, _input: ListingInput) => ({
          __kind__: "ok" as const,
          ok: upcoming,
        }),
      );
      const actor = createMockActor({
        isCallerAdmin: vi.fn(async () => true),
        listListings: vi.fn(async () => [upcoming]),
        updateListing,
      });

      renderApp("/admin", actor);
      await screen.findByText("Cherry Creek Estate Sale");

      await user.click(
        screen.getByTestId("admin.listings_table.edit_button.1"),
      );
      const endInput = await screen.findByTestId(
        "admin.form.sale_end_date_input",
      );
      await waitFor(() => {
        expect(endInput).toHaveValue("2026-10-06");
      });

      await user.clear(endInput);
      await user.type(endInput, "2026-10-03");
      await user.click(screen.getByTestId("admin.form.submit_button"));

      expect(
        await screen.findByTestId("admin.form.error_state"),
      ).toHaveTextContent(
        "The sale end date must be on or after the sale start date.",
      );
      expect(updateListing).not.toHaveBeenCalled();
    });
  });

  describe("range rendering across surfaces", () => {
    it("shows both dates on the directory card and detail page", async () => {
      const listing = makeListing({
        id: 2n,
        businessName: "Cherry Creek Estate Sale",
        category: Category.upcomingEstateSale,
        saleDate: "2026-10-03",
        saleEndDate: "2026-10-05",
      });
      const actor = createMockActor({
        listListings: vi.fn(async () => [listing]),
        getListing: vi.fn(async () => listing),
      });

      const { unmount } = renderApp("/", actor);
      const card = await screen.findByText("Cherry Creek Estate Sale");
      const cardLink = card.closest("a");
      expect(cardLink).not.toBeNull();
      const cardTime = within(cardLink as HTMLElement).getByText(
        (_content, element) => element?.tagName.toLowerCase() === "time",
      );
      expect(cardTime.textContent).toContain("Oct 3");
      expect(cardTime.textContent).toContain("Oct 5");
      unmount();

      renderApp("/listing/2", actor);
      const detailDate = await screen.findByTestId("listing.sale_date");
      expect(detailDate.textContent).toContain("Oct 3");
      expect(detailDate.textContent).toContain("Oct 5");
    });

    it("shows the start date alone on the card and detail page when there is no end date", async () => {
      const listing = makeListing({
        id: 2n,
        businessName: "Single Day Sale",
        category: Category.upcomingEstateSale,
        saleDate: "2026-10-03",
      });
      const actor = createMockActor({
        listListings: vi.fn(async () => [listing]),
        getListing: vi.fn(async () => listing),
      });

      const { unmount } = renderApp("/", actor);
      const card = await screen.findByText("Single Day Sale");
      const cardLink = card.closest("a");
      const cardTime = within(cardLink as HTMLElement).getByText(
        (_content, element) => element?.tagName.toLowerCase() === "time",
      );
      expect(cardTime.textContent).toContain("Oct 3");
      expect(cardTime.textContent).not.toContain("–");
      unmount();

      renderApp("/listing/2", actor);
      const detailDate = await screen.findByTestId("listing.sale_date");
      expect(detailDate.textContent).toContain("Oct 3");
      expect(detailDate.textContent).not.toContain("–");
    });

    it("shows the range in the admin table", async () => {
      setAuth({ isAuthenticated: true, principalId: "owner-principal" });
      const ranged = makeListing({
        id: 2n,
        businessName: "Cherry Creek Estate Sale",
        category: Category.upcomingEstateSale,
        saleDate: "2026-10-03",
        saleEndDate: "2026-10-05",
      });
      const actor = createMockActor({
        isCallerAdmin: vi.fn(async () => true),
        listListings: vi.fn(async () => [ranged]),
      });

      renderApp("/admin", actor);
      await screen.findByText("Cherry Creek Estate Sale");

      const row = screen.getByTestId("admin.listings_table.row.1");
      const time = within(row).getByText(
        (_content, element) => element?.tagName.toLowerCase() === "time",
      );
      expect(time.textContent).toContain("Oct 3");
      expect(time.textContent).toContain("Oct 5");
    });

    it("shows no date range for an estate sale company on any surface", async () => {
      setAuth({ isAuthenticated: true, principalId: "owner-principal" });
      const company = makeListing({
        id: 1n,
        businessName: "Mile High Estate Sales",
        category: Category.estateSaleCompany,
      });
      const actor = createMockActor({
        isCallerAdmin: vi.fn(async () => true),
        listListings: vi.fn(async () => [company]),
        getListing: vi.fn(async () => company),
      });

      const { unmount } = renderApp("/", actor);
      const card = await screen.findByText("Mile High Estate Sales");
      const cardLink = card.closest("a");
      expect(
        within(cardLink as HTMLElement).queryByText(
          (_content, element) => element?.tagName.toLowerCase() === "time",
        ),
      ).toBeNull();
      unmount();

      renderApp("/listing/1", actor);
      await screen.findByRole("heading", { name: "Mile High Estate Sales" });
      expect(screen.queryByTestId("listing.sale_date")).not.toBeInTheDocument();
    });

    it("keeps the Past badge keyed off the start date, not the end date", async () => {
      // A sale whose start date has passed but whose end date is in the future
      // is still past: the badge follows the start date.
      const listing = makeListing({
        id: 3n,
        businessName: "Boulder Turnpike Estate Sale",
        category: Category.upcomingEstateSale,
        saleDate: "2026-08-22",
        saleEndDate: "2026-12-31",
        isPast: true,
      });
      const actor = createMockActor({
        listListings: vi.fn(async () => [listing]),
        getListing: vi.fn(async () => listing),
      });

      const { unmount } = renderApp("/", actor);
      const card = await screen.findByText("Boulder Turnpike Estate Sale");
      const cardLink = card.closest("a");
      expect(
        within(cardLink as HTMLElement).getByText("Past"),
      ).toBeInTheDocument();
      unmount();

      renderApp("/listing/3", actor);
      expect(await screen.findByTestId("listing.past_badge")).toHaveTextContent(
        "Past",
      );
    });
  });

  describe("API consumer contract", () => {
    it("sends the end date through updateListing for an edited range", async () => {
      const user = userEvent.setup();
      setAuth({ isAuthenticated: true, principalId: "owner-principal" });
      const upcoming = makeListing({
        id: 2n,
        businessName: "Cherry Creek Estate Sale",
        category: Category.upcomingEstateSale,
        saleDate: "2026-10-03",
        saleEndDate: "2026-10-05",
      });
      const updateListing = vi.fn(
        async (_id: bigint, _input: ListingInput) => ({
          __kind__: "ok" as const,
          ok: upcoming,
        }),
      );
      const actor = createMockActor({
        isCallerAdmin: vi.fn(async () => true),
        listListings: vi.fn(async () => [upcoming]),
        updateListing,
      });

      renderApp("/admin", actor);
      await screen.findByText("Cherry Creek Estate Sale");

      await user.click(
        screen.getByTestId("admin.listings_table.edit_button.1"),
      );
      const endInput = await screen.findByTestId(
        "admin.form.sale_end_date_input",
      );
      await waitFor(() => {
        expect(endInput).toHaveValue("2026-10-05");
      });

      await user.clear(endInput);
      await user.type(endInput, "2026-10-07");
      await user.click(screen.getByTestId("admin.form.submit_button"));

      await waitFor(() => {
        expect(updateListing).toHaveBeenCalledTimes(1);
      });
      expect(updateListing).toHaveBeenCalledWith(
        2n,
        expect.objectContaining({
          category: Category.upcomingEstateSale,
          saleDate: "2026-10-03",
          saleEndDate: "2026-10-07",
        }),
      );
    });

    it("keeps a listing without an end date working end to end", async () => {
      // A legacy listing (no end date) still renders and edits without one.
      const legacy: ListingView = makeListing({
        id: 5n,
        businessName: "Legacy Single Day Sale",
        category: Category.upcomingEstateSale,
        saleDate: "2026-10-03",
      });
      const actor = createMockActor({
        listListings: vi.fn(async () => [legacy]),
        getListing: vi.fn(async () => legacy),
      });

      renderApp("/listing/5", actor);
      const detailDate = await screen.findByTestId("listing.sale_date");
      expect(detailDate.textContent).toContain("Oct 3");
      expect(detailDate.textContent).not.toContain("–");
    });
  });
});
