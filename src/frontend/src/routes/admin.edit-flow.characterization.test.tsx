import { Category } from "@/backend";
import type { ListingInput } from "@/backend";
import { createMockActor, makeListing, renderApp } from "@/test/harness";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Characterization of the admin edit flow that must survive the change to how
 * the editor is presented.
 *
 * The accepted requirement is: clicking Edit on a listing row opens an editor
 * for that listing, and saving the changes updates the listing. The intentional
 * change is only *where/how* the editor is presented (for example an inline
 * editor anchored to the clicked row, or a modal/drawer). The data flow below
 * is the behavior that must remain identical:
 *
 *   - Edit loads the clicked row's listing — not the first row's — into the
 *     editor, with every editable field populated from that listing;
 *   - saving sends `updateListing` with the exact backend id of the edited
 *     listing and the edited values;
 *   - canceling an edit returns the editor to create mode and clears the
 *     loaded values, so a subsequent save creates rather than updates.
 *
 * These tests deliberately do NOT assert the editor's placement in the page
 * (top-of-page vs. anchored vs. modal) or any scroll behavior, because that is
 * exactly what the change is allowed to alter. They assert only that the editor
 * is present in the document and reachable through its fields once Edit is
 * clicked.
 *
 * The backend actor is a typed local mock, so this proves the frontend's
 * rendering and call contract, not the canister's persistence. The canister's
 * own update behavior is exercised by the PocketIC lane.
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

/** A valid, fully populated upcoming-sale listing used as the edit target. */
function upcomingListing() {
  return makeListing({
    id: 22n,
    businessName: "Highlands Ranch Estate Sale",
    category: Category.upcomingEstateSale,
    shortDescription: "A two-day sale of mid-century furniture.",
    website: "https://highlandsranchestatesale.com",
    phone: "303-555-0199",
    email: "hello@highlandsranchestatesale.com",
    location: "Highlands Ranch, CO",
    saleDate: "2026-11-14",
    saleEndDate: "2026-11-15",
  });
}

describe("admin edit flow characterization", () => {
  beforeEach(() => {
    setAuth({});
  });

  it("loads the clicked row's listing, not the first row's, into the editor", async () => {
    const user = userEvent.setup();
    setAuth({ isAuthenticated: true, principalId: "owner-principal" });

    const first = makeListing({
      id: 1n,
      businessName: "First Row Estate Sales",
      category: Category.estateSaleCompany,
      location: "Denver",
    });
    const second = makeListing({
      id: 2n,
      businessName: "Second Row Estate Sales",
      category: Category.estateSaleCompany,
      location: "Aurora",
    });
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => [first, second]),
    });

    renderApp("/admin", actor);
    await screen.findByText("Second Row Estate Sales");

    // Click Edit on the SECOND row. The editor must load that listing, not the
    // first row's, regardless of where the editor is presented.
    await user.click(screen.getByTestId("admin.listings_table.edit_button.2"));

    const nameInput = screen.getByTestId("admin.form.business_name_input");
    await waitFor(() => {
      expect(nameInput).toHaveValue("Second Row Estate Sales");
    });
    expect(screen.getByTestId("admin.form.location_input")).toHaveValue(
      "Aurora",
    );
    // The first row's values are not the ones loaded.
    expect(nameInput).not.toHaveValue("First Row Estate Sales");
  });

  it("populates every editable field from the clicked listing", async () => {
    const user = userEvent.setup();
    setAuth({ isAuthenticated: true, principalId: "owner-principal" });
    const existing = upcomingListing();
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => [existing]),
    });

    renderApp("/admin", actor);
    await screen.findByText("Highlands Ranch Estate Sale");

    await user.click(screen.getByTestId("admin.listings_table.edit_button.1"));

    await waitFor(() => {
      expect(screen.getByTestId("admin.form.business_name_input")).toHaveValue(
        "Highlands Ranch Estate Sale",
      );
    });
    expect(screen.getByTestId("admin.form.location_input")).toHaveValue(
      "Highlands Ranch, CO",
    );
    expect(screen.getByTestId("admin.form.description_textarea")).toHaveValue(
      "A two-day sale of mid-century furniture.",
    );
    expect(screen.getByTestId("admin.form.website_input")).toHaveValue(
      "https://highlandsranchestatesale.com",
    );
    expect(screen.getByTestId("admin.form.phone_input")).toHaveValue(
      "303-555-0199",
    );
    expect(screen.getByTestId("admin.form.email_input")).toHaveValue(
      "hello@highlandsranchestatesale.com",
    );
    // The upcoming-sale category exposes the date fields, populated from the
    // listing's start and end dates.
    expect(screen.getByTestId("admin.form.sale_date_input")).toHaveValue(
      "2026-11-14",
    );
    expect(screen.getByTestId("admin.form.sale_end_date_input")).toHaveValue(
      "2026-11-15",
    );
  });

  it("saves the edited values with the exact backend id of the edited listing", async () => {
    const user = userEvent.setup();
    setAuth({ isAuthenticated: true, principalId: "owner-principal" });
    const existing = makeListing({
      id: 77n,
      businessName: "Original Name Estate Sales",
      category: Category.estateSaleCompany,
      shortDescription: "Original description.",
      website: "https://original.example",
      location: "Lakewood",
    });
    const updateListing = vi.fn(async (_id: bigint, _input: ListingInput) => ({
      __kind__: "ok" as const,
      ok: { ...existing, businessName: "Edited Name Estate Sales" },
    }));
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => [existing]),
      updateListing,
    });

    renderApp("/admin", actor);
    await screen.findByText("Original Name Estate Sales");

    await user.click(screen.getByTestId("admin.listings_table.edit_button.1"));
    const nameInput = screen.getByTestId("admin.form.business_name_input");
    await waitFor(() => {
      expect(nameInput).toHaveValue("Original Name Estate Sales");
    });

    await user.clear(nameInput);
    await user.type(nameInput, "Edited Name Estate Sales");
    await user.click(screen.getByTestId("admin.form.submit_button"));

    await waitFor(() => {
      expect(updateListing).toHaveBeenCalledTimes(1);
    });
    expect(updateListing).toHaveBeenCalledWith(
      77n,
      expect.objectContaining({
        businessName: "Edited Name Estate Sales",
        location: "Lakewood",
      }),
    );
    // The success confirmation names the edited listing.
    expect(
      await screen.findByTestId("admin.form.success_state"),
    ).toHaveTextContent("Saved changes to Edited Name Estate Sales.");
  });

  it("returns the editor to create mode when an edit is canceled", async () => {
    const user = userEvent.setup();
    setAuth({ isAuthenticated: true, principalId: "owner-principal" });
    const existing = makeListing({
      id: 5n,
      businessName: "Cancelable Estate Sales",
      category: Category.estateSaleCompany,
      location: "Thornton",
    });
    const createListing = vi.fn(async (_input: ListingInput) => ({
      __kind__: "ok" as const,
      ok: makeListing({ id: 6n }),
    }));
    const updateListing = vi.fn(async (_id: bigint, _input: ListingInput) => ({
      __kind__: "ok" as const,
      ok: existing,
    }));
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => [existing]),
      createListing,
      updateListing,
    });

    renderApp("/admin", actor);
    await screen.findByText("Cancelable Estate Sales");

    await user.click(screen.getByTestId("admin.listings_table.edit_button.1"));
    await waitFor(() => {
      expect(screen.getByTestId("admin.form.business_name_input")).toHaveValue(
        "Cancelable Estate Sales",
      );
    });

    // Cancel the edit: the loaded values are cleared and the editor is back in
    // create mode. The form renders two cancel controls (a header "Cancel edit"
    // and a footer "Cancel"), so target the header one by its accessible name.
    const form = screen.getByTestId("admin.form");
    await user.click(within(form).getByRole("button", { name: "Cancel edit" }));
    await waitFor(() => {
      expect(screen.getByTestId("admin.form.business_name_input")).toHaveValue(
        "",
      );
    });
    expect(screen.getByTestId("admin.form.location_input")).toHaveValue("");

    // A subsequent submit creates rather than updates.
    await user.type(
      screen.getByTestId("admin.form.business_name_input"),
      "Fresh Estate Co",
    );
    await user.type(screen.getByTestId("admin.form.location_input"), "Denver");
    await user.type(
      screen.getByTestId("admin.form.description_textarea"),
      "A brand new listing.",
    );
    await user.type(
      screen.getByTestId("admin.form.website_input"),
      "https://fresh.example",
    );
    await user.click(screen.getByTestId("admin.form.submit_button"));

    await waitFor(() => {
      expect(createListing).toHaveBeenCalledTimes(1);
    });
    expect(updateListing).not.toHaveBeenCalled();
  });
});
