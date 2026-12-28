import { Category } from "@/backend";
import type { ListingInput, ListingView } from "@/backend";
import { createMockActor, makeListing, renderApp } from "@/test/harness";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Characterization of the persistence-relevant contract that must survive the
 * change to the internal persistence/upgrade mechanism.
 *
 * The accepted requirement is that all important user data — listings, the
 * admin/access-control state, and the listing-id counter — survives a canister
 * upgrade. The upgrade mechanism itself is the only thing allowed to change;
 * every user-visible behavior must stay identical.
 *
 * These tests deliberately do NOT assert how state is stored or migrated. They
 * protect the observable frontend contract that a persistence change can break
 * even when the canister still compiles and deploys:
 *
 *   - a listing's id is a stable identifier: the admin table passes the exact
 *     backend id to update and delete, and the detail route resolves the id
 *     from the URL. A migration that renumbers listings or resets the counter
 *     would silently retarget edits and break shared deep links;
 *   - the public API surface the frontend consumes keeps its shape, so a
 *     persistence rewrite cannot drop or rename a method the UI calls.
 *
 * The backend actor is a typed local mock, so this proves the frontend's
 * consumer contract, not the canister's storage. The canister's own upgrade
 * behavior is exercised by the PocketIC lane when a wasm is available.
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

describe("persistence-relevant frontend contract", () => {
  beforeEach(() => {
    setAuth({});
  });

  it("targets update and delete with the exact id the backend returned", async () => {
    const user = userEvent.setup();
    setAuth({ isAuthenticated: true, principalId: "owner-principal" });

    // A non-trivial id: a migration that renumbers from zero would not produce
    // this value, so the assertion fails loudly if the id is not carried
    // through verbatim.
    const existing = makeListing({
      id: 41n,
      businessName: "Persisted Estate Sales",
      category: Category.estateSaleCompany,
    });
    const updateListing = vi.fn(async (_id: bigint, _input: ListingInput) => ({
      __kind__: "ok" as const,
      ok: { ...existing, businessName: "Persisted Estate Sales (Renamed)" },
    }));
    const deleteListing = vi.fn(async (_id: bigint) => ({
      __kind__: "ok" as const,
      ok: null,
    }));
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => [existing]),
      updateListing,
      deleteListing,
    });

    renderApp("/admin", actor);
    await screen.findByText("Persisted Estate Sales");

    // Edit carries the backend id, not a row index or a re-derived value.
    await user.click(screen.getByTestId("admin.listings_table.edit_button.1"));
    const nameInput = screen.getByTestId("admin.form.business_name_input");
    await waitFor(() => {
      expect(nameInput).toHaveValue("Persisted Estate Sales");
    });
    await user.clear(nameInput);
    await user.type(nameInput, "Persisted Estate Sales (Renamed)");
    await user.click(screen.getByTestId("admin.form.submit_button"));
    await waitFor(() => {
      expect(updateListing).toHaveBeenCalledWith(
        41n,
        expect.objectContaining({
          businessName: "Persisted Estate Sales (Renamed)",
        }),
      );
    });

    // Delete carries the same backend id.
    await user.click(
      screen.getByTestId("admin.listings_table.delete_button.1"),
    );
    await user.click(
      screen.getByTestId("admin.listings_table.confirm_delete_button.1"),
    );
    await waitFor(() => {
      expect(deleteListing).toHaveBeenCalledWith(41n);
    });
  });

  it("resolves a listing detail by the id in the URL, not by list position", async () => {
    // The detail route parses the URL id and asks the backend for exactly that
    // id. A persistence change that renumbers listings would make a shared
    // /listing/<id> link resolve to a different record.
    const listing = makeListing({
      id: 7n,
      businessName: "Deep Link Estate Sale",
      category: Category.estateSaleCompany,
    });
    const getListing = vi.fn(async (_id: bigint) => listing);
    const actor = createMockActor({ getListing });

    renderApp("/listing/7", actor);

    expect(
      await screen.findByRole("heading", { name: "Deep Link Estate Sale" }),
    ).toBeInTheDocument();
    expect(getListing).toHaveBeenCalledWith(7n);
  });

  it("keeps the public API surface the frontend consumes callable", async () => {
    // The persistence rewrite must not drop or rename a method the UI calls.
    // This is a typed consumer contract: the mock is checked against the app's
    // own exported types, so a signature change in the generated bindings
    // breaks this file at type-check time.
    const actor = createMockActor({
      listListings: vi.fn(async () => [] as ListingView[]),
      getListing: vi.fn(async () => null),
      isCallerAdmin: vi.fn(async () => false),
      createListing: vi.fn(async () => {
        throw new Error("not called");
      }),
      updateListing: vi.fn(async () => {
        throw new Error("not called");
      }),
      deleteListing: vi.fn(async () => {
        throw new Error("not called");
      }),
    });

    // Every method the directory and admin surfaces depend on is present and
    // callable with the shapes the app uses.
    await expect(actor.listListings()).resolves.toEqual([]);
    await expect(actor.getListing(1n)).resolves.toBeNull();
    await expect(actor.isCallerAdmin()).resolves.toBe(false);
    expect(typeof actor.createListing).toBe("function");
    expect(typeof actor.updateListing).toBe("function");
    expect(typeof actor.deleteListing).toBe("function");
  });
});
