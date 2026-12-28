import { Category } from "@/backend";
import type { ListingInput } from "@/backend";
import { createMockActor, makeListing, renderApp } from "@/test/harness";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Characterization of the admin page behavior that the "Backup & restore"
 * change must preserve.
 *
 * The accepted change adds an owner-only Backup & restore section below the
 * listings table. It intentionally adds new controls, so these tests
 * deliberately do NOT assert that the page has no backup/restore UI, nor freeze
 * the page's exact section order. They protect the observable behavior that
 * must survive the addition:
 *
 *   - the owner still sees the listings table with every row and its inline
 *     edit / delete controls, and the create form still sits above it;
 *   - the owner can still create, edit, and delete a listing, and each mutation
 *     still reaches the backend with the exact id and input;
 *   - the owner can still search the directory and open a listing detail page;
 *   - anonymous visitors and signed-in non-owners still see the Restricted page
 *     and never reach the admin tools.
 *
 * The backend actor is a typed local mock, so this proves the frontend's
 * rendering and call contract, not the canister. The canister's own behavior is
 * exercised by the PocketIC lane.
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

/** Sign in as the owner the backend reports as admin. */
function setOwner() {
  setAuth({ isAuthenticated: true, principalId: "owner-principal" });
}

describe("admin page baseline ahead of Backup & restore", () => {
  beforeEach(() => {
    setAuth({});
  });

  it("keeps the create form above the listings table for the owner", async () => {
    setOwner();
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => [
        makeListing({ id: 1n, businessName: "Mile High Estate Sales" }),
      ]),
    });

    renderApp("/admin", actor);

    const form = await screen.findByTestId("admin.form");
    const table = await screen.findByTestId("admin.listings_table");
    expect(form).toBeInTheDocument();
    expect(table).toBeInTheDocument();
    // The create form precedes the table in document order.
    expect(
      form.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByTestId("admin.listings_table.row.1")).toBeInTheDocument();
  });

  it("still creates a listing and sends the typed input to the backend", async () => {
    const user = userEvent.setup();
    setOwner();
    const created = makeListing({
      id: 42n,
      businessName: "Fresh Estate Co",
      category: Category.estateSaleCompany,
      shortDescription: "A brand new listing.",
      website: "https://fresh.example",
      location: "Denver",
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
    expect(createListing).toHaveBeenCalledWith(
      expect.objectContaining({
        businessName: "Fresh Estate Co",
        location: "Denver",
        website: "https://fresh.example",
        category: Category.estateSaleCompany,
      }),
    );
    expect(
      await screen.findByTestId("admin.form.success_state"),
    ).toHaveTextContent("Added Fresh Estate Co to the directory.");
  });

  it("still edits a listing with the exact backend id and refreshes the table", async () => {
    const user = userEvent.setup();
    setOwner();
    const existing = makeListing({
      id: 8n,
      businessName: "Before Rename Estate Sales",
      category: Category.estateSaleCompany,
      shortDescription: "Original description.",
      website: "https://before.example",
      location: "Aurora",
    });
    const renamed = { ...existing, businessName: "After Rename Estate Sales" };
    let saved = false;
    const listListings = vi.fn(async () => (saved ? [renamed] : [existing]));
    const updateListing = vi.fn(async (_id: bigint, _input: ListingInput) => {
      saved = true;
      return { __kind__: "ok" as const, ok: renamed };
    });
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings,
      updateListing,
    });

    renderApp("/admin", actor);
    await screen.findByText("Before Rename Estate Sales");

    await user.click(screen.getByTestId("admin.listings_table.edit_button.1"));
    const nameInput = screen.getByTestId("admin.form.business_name_input");
    await waitFor(() => {
      expect(nameInput).toHaveValue("Before Rename Estate Sales");
    });

    await user.clear(nameInput);
    await user.type(nameInput, "After Rename Estate Sales");
    await user.click(screen.getByTestId("admin.form.submit_button"));

    await waitFor(() => {
      expect(updateListing).toHaveBeenCalledWith(
        8n,
        expect.objectContaining({ businessName: "After Rename Estate Sales" }),
      );
    });
    // The refreshed list shows the updated value.
    expect(
      await screen.findByText("After Rename Estate Sales"),
    ).toBeInTheDocument();
    expect(listListings.mock.calls.length).toBeGreaterThan(1);
  });

  it("still deletes a listing after inline confirmation", async () => {
    const user = userEvent.setup();
    setOwner();
    const existing = makeListing({
      id: 9n,
      businessName: "Doomed Estate Sale",
      category: Category.estateSaleCompany,
    });
    const deleteListing = vi.fn(async (_id: bigint) => ({
      __kind__: "ok" as const,
      ok: null,
    }));
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => [existing]),
      deleteListing,
    });

    renderApp("/admin", actor);
    await screen.findByText("Doomed Estate Sale");

    await user.click(
      screen.getByTestId("admin.listings_table.delete_button.1"),
    );
    const row = screen.getByTestId("admin.listings_table.row.1");
    await user.click(
      within(row).getByTestId("admin.listings_table.confirm_delete_button.1"),
    );

    await waitFor(() => {
      expect(deleteListing).toHaveBeenCalledWith(9n);
    });
    expect(
      await screen.findByTestId("admin.form.success_state"),
    ).toHaveTextContent("Removed Doomed Estate Sale from the directory.");
  });

  it("still searches the directory and opens a listing detail page", async () => {
    const user = userEvent.setup();
    const listings = [
      makeListing({
        id: 1n,
        businessName: "Mile High Estate Sales",
        category: Category.estateSaleCompany,
        shortDescription: "Full-service liquidation.",
      }),
      makeListing({
        id: 2n,
        businessName: "Cherry Creek Estate Sale",
        category: Category.upcomingEstateSale,
        shortDescription: "Three-day sale featuring vintage vinyl.",
        saleDate: "2026-10-03",
      }),
    ];
    const actor = createMockActor({
      listListings: vi.fn(async () => listings),
      getListing: vi.fn(
        async (id: bigint) =>
          listings.find((listing) => listing.id === id) ?? null,
      ),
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

    await user.click(screen.getByText("Cherry Creek Estate Sale"));

    expect(
      await screen.findByRole("heading", { name: "Cherry Creek Estate Sale" }),
    ).toBeInTheDocument();
    expect(actor.getListing).toHaveBeenCalledWith(2n);
  });

  it("still shows the Restricted page and no admin tools to a signed-in non-owner", async () => {
    setAuth({
      isAuthenticated: true,
      principalId: "some-other-signed-in-principal",
    });
    const createListing = vi.fn(async () => {
      throw new Error("createListing must not be called for a non-owner");
    });
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => false),
      listListings: vi.fn(async () => [makeListing({ id: 1n })]),
      createListing,
    });

    renderApp("/admin", actor);

    expect(
      await screen.findByTestId("admin.access_denied_state"),
    ).toBeInTheDocument();
    expect(screen.getByText("Restricted")).toBeInTheDocument();
    expect(
      screen.getByText("This area is for the site owner"),
    ).toBeInTheDocument();
    // No admin tooling mounts for a non-owner.
    expect(screen.queryByTestId("admin.page")).not.toBeInTheDocument();
    expect(screen.queryByTestId("admin.form")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("admin.listings_table"),
    ).not.toBeInTheDocument();

    await waitFor(() => {
      expect(actor.isCallerAdmin).toHaveBeenCalled();
    });
    expect(createListing).not.toHaveBeenCalled();
  });

  it("still shows the sign-in prompt and no admin tools to an anonymous visitor", async () => {
    const actor = createMockActor({
      listListings: vi.fn(async () => []),
    });

    renderApp("/admin", actor);

    expect(
      await screen.findByTestId("admin.access_denied_state"),
    ).toBeInTheDocument();
    expect(screen.getByText("Sign in to manage listings")).toBeInTheDocument();
    expect(screen.getByTestId("admin.sign_in_button")).toBeInTheDocument();
    expect(screen.queryByTestId("admin.page")).not.toBeInTheDocument();
    expect(screen.queryByTestId("admin.form")).not.toBeInTheDocument();
  });
});
