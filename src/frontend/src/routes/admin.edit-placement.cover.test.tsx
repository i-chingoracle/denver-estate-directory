import { Category } from "@/backend";
import type { ListingInput, ListingView } from "@/backend";
import { createMockActor, makeListing, renderApp } from "@/test/harness";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Current-change coverage for the accepted admin edit-flow change: clicking
 * Edit on a listing row opens an editor for that listing *anchored to the
 * clicked row*, so it is visible without scrolling back to the top of the page.
 *
 * The characterization suite (`admin.edit-flow.characterization.test.tsx`)
 * already protects the data flow — the clicked listing's values load, saving
 * targets the exact backend id, canceling returns to create mode. This file
 * covers what that suite deliberately left unasserted because the change was
 * allowed to alter it:
 *
 *   - the editor is rendered inside the table, directly beneath the clicked
 *     row, rather than as a single top-of-page form;
 *   - the top-of-page create form is not shown while an edit is open;
 *   - saving an edit refreshes the listing list so the updated values appear;
 *   - creating a new listing still works and still renders at the top.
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

describe("admin edit placement", () => {
  beforeEach(() => {
    setAuth({});
  });

  it("renders the editor inside the table, directly beneath the clicked row", async () => {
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

    // Before any edit, no editor row exists inside the table.
    expect(
      screen.queryByTestId("admin.listings_table.editor_row.1"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("admin.listings_table.editor_row.2"),
    ).not.toBeInTheDocument();

    await user.click(screen.getByTestId("admin.listings_table.edit_button.2"));

    // The editor is anchored to the SECOND row, not the first, and it lives
    // inside the table element rather than in a separate top-of-page block.
    const editorRow = await screen.findByTestId(
      "admin.listings_table.editor_row.2",
    );
    expect(
      screen.queryByTestId("admin.listings_table.editor_row.1"),
    ).not.toBeInTheDocument();
    expect(
      within(screen.getByTestId("admin.listings_table")).getByTestId(
        "admin.form",
      ),
    ).toBeInTheDocument();
    expect(within(editorRow).getByTestId("admin.form")).toBeInTheDocument();

    // The editor row is a sibling that follows the clicked row in document
    // order, so it appears exactly where the admin clicked.
    const clickedRow = screen.getByTestId("admin.listings_table.row.2");
    expect(
      clickedRow.compareDocumentPosition(editorRow) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("hides the top-of-page create form while an edit is open", async () => {
    const user = userEvent.setup();
    setAuth({ isAuthenticated: true, principalId: "owner-principal" });
    const existing = makeListing({
      id: 3n,
      businessName: "Only Row Estate Sales",
      category: Category.estateSaleCompany,
    });
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => [existing]),
    });

    renderApp("/admin", actor);
    await screen.findByText("Only Row Estate Sales");

    // In create state there is exactly one form, and it is not inside the table.
    expect(screen.getAllByTestId("admin.form")).toHaveLength(1);
    expect(
      within(screen.getByTestId("admin.listings_table")).queryByTestId(
        "admin.form",
      ),
    ).not.toBeInTheDocument();

    await user.click(screen.getByTestId("admin.listings_table.edit_button.1"));

    // While editing there is still exactly one form, now inside the table: the
    // top-of-page create form is gone rather than duplicated.
    await screen.findByTestId("admin.listings_table.editor_row.1");
    expect(screen.getAllByTestId("admin.form")).toHaveLength(1);
    expect(
      within(screen.getByTestId("admin.listings_table")).getByTestId(
        "admin.form",
      ),
    ).toBeInTheDocument();
  });

  it("refreshes the listing list after a save so the updated values appear", async () => {
    const user = userEvent.setup();
    setAuth({ isAuthenticated: true, principalId: "owner-principal" });
    const existing = makeListing({
      id: 8n,
      businessName: "Before Rename Estate Sales",
      category: Category.estateSaleCompany,
      shortDescription: "Original description.",
      website: "https://before.example",
      location: "Aurora",
    });
    const renamed: ListingView = {
      ...existing,
      businessName: "After Rename Estate Sales",
    };
    // The list read returns the old value until the update lands, then the new
    // one — so the table only shows the new name if the mutation invalidates
    // and refetches the listings query.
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

    // The refreshed list shows the updated value, and the editor has closed.
    expect(
      await screen.findByText("After Rename Estate Sales"),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.queryByTestId("admin.listings_table.editor_row.1"),
      ).not.toBeInTheDocument();
    });
    expect(listListings.mock.calls.length).toBeGreaterThan(1);
  });

  it("still creates a new listing from the top-of-page form", async () => {
    const user = userEvent.setup();
    setAuth({ isAuthenticated: true, principalId: "owner-principal" });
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
    // Seed one existing listing so the table renders alongside the create form.
    const existing = makeListing({
      id: 1n,
      businessName: "Existing Estate Sales",
      category: Category.estateSaleCompany,
    });
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => [existing]),
      createListing,
    });

    renderApp("/admin", actor);
    await screen.findByTestId("admin.form");
    await screen.findByText("Existing Estate Sales");

    // The create form is at the top of the page, outside the table.
    expect(
      within(screen.getByTestId("admin.listings_table")).queryByTestId(
        "admin.form",
      ),
    ).not.toBeInTheDocument();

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
        category: Category.estateSaleCompany,
      }),
    );
    expect(
      await screen.findByTestId("admin.form.success_state"),
    ).toHaveTextContent("Added Fresh Estate Co to the directory.");
  });
});
