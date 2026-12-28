import { Category } from "@/backend";
import type { ListingInput, ListingView } from "@/backend";
import {
  emptyListingForm,
  formToInput,
  formatSaleDate,
  listingToForm,
  parseSaleDate,
  toListingDisplay,
  validateListingForm,
} from "@/lib/format";
import { createMockActor, makeListing, renderApp } from "@/test/harness";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Characterization of the existing single sale-date behavior for the
 * `Upcoming Estate Sale` category, ahead of the change that adds a sale END
 * date alongside the existing date (which becomes the start date).
 *
 * The end-date addition intentionally changes the *shape* of the sale-date
 * form, detail page, card, and admin table, so these tests deliberately do NOT
 * freeze that shape: they do not assert how many date inputs exist, the exact
 * label of the existing field, or the exact set of fields on the form/display
 * types. They protect the observable semantics that must survive the change:
 *
 *   - an ISO `YYYY-MM-DD` sale date parses without timezone drift and formats
 *     to a non-empty human label;
 *   - a listing's stored sale date round-trips through the display mapping and
 *     the form mapping unchanged;
 *   - an upcoming sale requires a date, while a company listing does not;
 *   - the admin form only offers a sale date for the upcoming category, and a
 *     typed date reaches the backend input;
 *   - a dated upcoming sale renders its date on the card, detail page, and
 *     admin table, while an undated company listing renders none.
 *
 * The backend actor is a typed local mock, so this proves the frontend's
 * rendering and transformation contract, not the canister. The canister's own
 * date handling is exercised by the PocketIC lane when a wasm is available.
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

describe("single sale-date baseline", () => {
  beforeEach(() => {
    setAuth({});
  });

  describe("ISO date parsing and formatting", () => {
    it("parses a yyyy-mm-dd date to the same UTC calendar day", () => {
      const date = parseSaleDate("2026-10-03");
      expect(date).not.toBeNull();
      // Read the UTC parts so a non-UTC test host cannot shift the day.
      expect(date?.getUTCFullYear()).toBe(2026);
      expect(date?.getUTCMonth()).toBe(9);
      expect(date?.getUTCDate()).toBe(3);
    });

    it("formats a valid date to a non-empty label and rejects malformed input", () => {
      const label = formatSaleDate("2026-10-03");
      expect(label).not.toBeNull();
      expect(label?.trim().length).toBeGreaterThan(0);

      // A missing or non-ISO date has no label rather than an invalid one.
      expect(formatSaleDate(undefined)).toBeNull();
      expect(formatSaleDate("")).toBeNull();
      expect(formatSaleDate("not-a-date")).toBeNull();
      expect(formatSaleDate("10/03/2026")).toBeNull();
    });
  });

  describe("listing display and form mapping", () => {
    it("carries a stored sale date through the display mapping unchanged", () => {
      const listing = makeListing({
        id: 2n,
        category: Category.upcomingEstateSale,
        saleDate: "2026-10-03",
      });

      const display = toListingDisplay(listing);

      // The ISO value the backend stored survives verbatim for the date input.
      expect(display.saleDateInput).toBe("2026-10-03");
      // The human label is derived, not the raw ISO string.
      expect(display.saleDateLabel).not.toBeNull();
      expect(display.saleDateLabel).not.toBe("2026-10-03");
      expect(display.categoryLabel).toBe("Upcoming Estate Sale");
    });

    it("leaves the display date empty when the listing has no sale date", () => {
      const listing = makeListing({
        id: 1n,
        category: Category.estateSaleCompany,
      });

      const display = toListingDisplay(listing);

      expect(display.saleDateInput).toBe("");
      expect(display.saleDateLabel).toBeNull();
    });

    it("round-trips a sale date from a listing into the form and back to input", () => {
      const listing = makeListing({
        id: 2n,
        category: Category.upcomingEstateSale,
        saleDate: "2026-10-03",
      });

      const form = listingToForm(listing);
      expect(form.saleDate).toBe("2026-10-03");

      const input = formToInput(form);
      expect(input.saleDate).toBe("2026-10-03");
    });

    it("drops a blank sale date from the backend input", () => {
      const form = emptyListingForm(Category.upcomingEstateSale);
      form.saleDate = "   ";

      const input = formToInput(form);

      expect(input.saleDate).toBeUndefined();
    });
  });

  describe("sale-date validation", () => {
    it("requires a sale date for an upcoming estate sale", () => {
      const form = emptyListingForm(Category.upcomingEstateSale);
      form.businessName = "Cherry Creek Estate Sale";
      form.shortDescription = "A three-day sale.";
      form.website = "https://cherrycreekestatesale.com";
      form.location = "Cherry Creek, Denver";
      form.saleDate = "";

      expect(validateListingForm(form)).toBe(
        "Upcoming estate sales need a sale date.",
      );
    });

    it("accepts an upcoming estate sale once a date is present", () => {
      const form = emptyListingForm(Category.upcomingEstateSale);
      form.businessName = "Cherry Creek Estate Sale";
      form.shortDescription = "A three-day sale.";
      form.website = "https://cherrycreekestatesale.com";
      form.location = "Cherry Creek, Denver";
      form.saleDate = "2026-10-03";

      expect(validateListingForm(form)).toBeNull();
    });

    it("does not require a sale date for an estate sale company", () => {
      const form = emptyListingForm(Category.estateSaleCompany);
      form.businessName = "Mile High Estate Sales";
      form.shortDescription = "Full-service liquidation.";
      form.website = "https://milehighestatesales.com";
      form.location = "Washington Park, Denver";
      form.saleDate = "";

      expect(validateListingForm(form)).toBeNull();
    });
  });

  describe("admin form sale-date field", () => {
    it("offers a sale date only for the upcoming category", async () => {
      const user = userEvent.setup();
      setAuth({ isAuthenticated: true, principalId: "owner-principal" });
      const upcoming = makeListing({
        id: 2n,
        businessName: "Cherry Creek Estate Sale",
        category: Category.upcomingEstateSale,
        saleDate: "2026-10-03",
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

      // A company listing loaded into the form has no sale-date field.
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

      // An upcoming listing loaded into the form reveals the date field,
      // pre-filled with the stored ISO value.
      await user.click(
        screen.getByTestId("admin.listings_table.edit_button.1"),
      );
      const dateInput = await screen.findByTestId("admin.form.sale_date_input");
      await waitFor(() => {
        expect(dateInput).toHaveValue("2026-10-03");
      });
    });

    it("sends an edited upcoming sale date to the backend", async () => {
      const user = userEvent.setup();
      setAuth({ isAuthenticated: true, principalId: "owner-principal" });
      const upcoming = makeListing({
        id: 2n,
        businessName: "Cherry Creek Estate Sale",
        category: Category.upcomingEstateSale,
        saleDate: "2026-10-03",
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
      const dateInput = await screen.findByTestId("admin.form.sale_date_input");
      await waitFor(() => {
        expect(dateInput).toHaveValue("2026-10-03");
      });

      await user.clear(dateInput);
      await user.type(dateInput, "2026-10-05");
      await user.click(screen.getByTestId("admin.form.submit_button"));

      await waitFor(() => {
        expect(updateListing).toHaveBeenCalledTimes(1);
      });
      expect(updateListing).toHaveBeenCalledWith(
        2n,
        expect.objectContaining({
          category: Category.upcomingEstateSale,
          saleDate: "2026-10-05",
        }),
      );
    });

    it("blocks an upcoming sale with no date and never calls the backend", async () => {
      const user = userEvent.setup();
      setAuth({ isAuthenticated: true, principalId: "owner-principal" });
      const upcoming = makeListing({
        id: 2n,
        businessName: "Cherry Creek Estate Sale",
        category: Category.upcomingEstateSale,
        saleDate: "2026-10-03",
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
      const dateInput = await screen.findByTestId("admin.form.sale_date_input");
      await waitFor(() => {
        expect(dateInput).toHaveValue("2026-10-03");
      });

      await user.clear(dateInput);
      await user.click(screen.getByTestId("admin.form.submit_button"));

      expect(
        await screen.findByTestId("admin.form.error_state"),
      ).toHaveTextContent("Upcoming estate sales need a sale date.");
      expect(updateListing).not.toHaveBeenCalled();
    });
  });

  describe("sale-date rendering across surfaces", () => {
    it("renders the sale date on the directory card and detail page", async () => {
      const listing = makeListing({
        id: 2n,
        businessName: "Cherry Creek Estate Sale",
        category: Category.upcomingEstateSale,
        saleDate: "2026-10-03",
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
      // The ISO value is exposed on the machine-readable attribute.
      expect(cardTime).toHaveAttribute("dateTime", "2026-10-03");
      expect(cardTime.textContent?.trim().length).toBeGreaterThan(0);
      unmount();

      renderApp("/listing/2", actor);
      const detailDate = await screen.findByTestId("listing.sale_date");
      expect(detailDate.textContent?.trim().length).toBeGreaterThan(0);
    });

    it("renders no sale date for an undated company listing", async () => {
      const listing = makeListing({
        id: 1n,
        businessName: "Mile High Estate Sales",
        category: Category.estateSaleCompany,
      });
      const actor = createMockActor({
        listListings: vi.fn(async () => [listing]),
        getListing: vi.fn(async () => listing),
      });

      const { unmount } = renderApp("/", actor);
      const card = await screen.findByText("Mile High Estate Sales");
      const cardLink = card.closest("a");
      expect(cardLink).not.toBeNull();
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

    it("shows the sale date in the admin table and an em dash when absent", async () => {
      setAuth({ isAuthenticated: true, principalId: "owner-principal" });
      const dated = makeListing({
        id: 2n,
        businessName: "Cherry Creek Estate Sale",
        category: Category.upcomingEstateSale,
        saleDate: "2026-10-03",
      });
      const undated = makeListing({
        id: 1n,
        businessName: "Mile High Estate Sales",
        category: Category.estateSaleCompany,
      });
      const actor = createMockActor({
        isCallerAdmin: vi.fn(async () => true),
        listListings: vi.fn(async () => [dated, undated]),
      });

      renderApp("/admin", actor);
      await screen.findByText("Cherry Creek Estate Sale");

      const datedRow = screen.getByTestId("admin.listings_table.row.1");
      const datedTime = within(datedRow).getByText(
        (_content, element) => element?.tagName.toLowerCase() === "time",
      );
      expect(datedTime).toHaveAttribute("dateTime", "2026-10-03");

      const undatedRow = screen.getByTestId("admin.listings_table.row.2");
      expect(within(undatedRow).getByText("—")).toBeInTheDocument();
    });
  });
});
