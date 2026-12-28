import { Category } from "@/backend";
import type { ListingInput, ListingView } from "@/backend";
import { createMockActor, makeListing, renderApp } from "@/test/harness";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The admin journey: the access gate, the principal display, and create /
 * edit / delete against a typed local actor mock. The Internet Identity hook
 * is mocked at the module boundary so the gate can be driven without a real
 * sign-in flow.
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

describe("admin area", () => {
  beforeEach(() => {
    setAuth({});
  });

  it("shows the sign-in prompt to anonymous visitors instead of admin tools", async () => {
    const actor = createMockActor({
      listListings: vi.fn(async () => []),
    });

    renderApp("/admin", actor);

    expect(
      await screen.findByTestId("admin.access_denied_state"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("admin.sign_in_button")).toBeInTheDocument();
    expect(screen.queryByTestId("admin.page")).not.toBeInTheDocument();
    expect(screen.queryByTestId("admin.form")).not.toBeInTheDocument();
  });

  it("shows an access-denied message to a signed-in non-owner", async () => {
    setAuth({ isAuthenticated: true, principalId: "non-owner-principal" });
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => false),
      listListings: vi.fn(async () => []),
    });

    renderApp("/admin", actor);

    expect(
      await screen.findByTestId("admin.access_denied_state"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("This area is for the site owner"),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("admin.form")).not.toBeInTheDocument();
  });

  it("shows the admin tools and the signed-in principal ID to the owner", async () => {
    setAuth({
      isAuthenticated: true,
      principalId: "owner-principal-abc123",
    });
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => []),
    });

    renderApp("/admin", actor);

    expect(await screen.findByTestId("admin.page")).toBeInTheDocument();
    expect(screen.getByTestId("admin.principal_id")).toHaveTextContent(
      "owner-principal-abc123",
    );
    expect(screen.getByTestId("admin.form")).toBeInTheDocument();
  });

  it("creates a listing through the form and calls the backend with the input", async () => {
    const user = userEvent.setup();
    setAuth({ isAuthenticated: true, principalId: "owner-principal" });
    const created = makeListing({
      id: 42n,
      businessName: "New Denver Estate Co",
      category: Category.estateSaleCompany,
      shortDescription: "A brand new listing.",
      website: "https://newdenverestate.com",
      location: "Baker, Denver",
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
      "New Denver Estate Co",
    );
    await user.type(
      screen.getByTestId("admin.form.location_input"),
      "Baker, Denver",
    );
    await user.type(
      screen.getByTestId("admin.form.description_textarea"),
      "A brand new listing.",
    );
    await user.type(
      screen.getByTestId("admin.form.website_input"),
      "https://newdenverestate.com",
    );
    await user.click(screen.getByTestId("admin.form.submit_button"));

    await waitFor(() => {
      expect(createListing).toHaveBeenCalledTimes(1);
    });
    expect(createListing).toHaveBeenCalledWith(
      expect.objectContaining({
        businessName: "New Denver Estate Co",
        location: "Baker, Denver",
        website: "https://newdenverestate.com",
        category: Category.estateSaleCompany,
      }),
    );
    expect(
      await screen.findByTestId("admin.form.success_state"),
    ).toHaveTextContent("Added New Denver Estate Co to the directory.");
  });

  it("blocks submission and shows a validation error when required fields are blank", async () => {
    const user = userEvent.setup();
    setAuth({ isAuthenticated: true, principalId: "owner-principal" });
    const createListing = vi.fn(async (_input: ListingInput) => ({
      __kind__: "ok" as const,
      ok: makeListing({ id: 1n }),
    }));
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => []),
      createListing,
    });

    renderApp("/admin", actor);
    await screen.findByTestId("admin.form");

    await user.click(screen.getByTestId("admin.form.submit_button"));

    expect(
      await screen.findByTestId("admin.form.error_state"),
    ).toHaveTextContent("Business name is required.");
    expect(createListing).not.toHaveBeenCalled();
  });

  it("loads a listing into the form for editing and saves the update", async () => {
    const user = userEvent.setup();
    setAuth({ isAuthenticated: true, principalId: "owner-principal" });
    const existing = makeListing({
      id: 5n,
      businessName: "Old Name Estate Sales",
      category: Category.estateSaleCompany,
      shortDescription: "Original description.",
      website: "https://oldname.com",
      location: "Aurora",
    });
    const updated: ListingView = {
      ...existing,
      businessName: "Renamed Estate Sales",
    };
    const updateListing = vi.fn(async (_id: bigint, _input: ListingInput) => ({
      __kind__: "ok" as const,
      ok: updated,
    }));
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => [existing]),
      updateListing,
    });

    renderApp("/admin", actor);
    await screen.findByText("Old Name Estate Sales");

    await user.click(screen.getByTestId("admin.listings_table.edit_button.1"));
    const nameInput = screen.getByTestId("admin.form.business_name_input");
    await waitFor(() => {
      expect(nameInput).toHaveValue("Old Name Estate Sales");
    });

    await user.clear(nameInput);
    await user.type(nameInput, "Renamed Estate Sales");
    await user.click(screen.getByTestId("admin.form.submit_button"));

    await waitFor(() => {
      expect(updateListing).toHaveBeenCalledTimes(1);
    });
    expect(updateListing).toHaveBeenCalledWith(
      5n,
      expect.objectContaining({ businessName: "Renamed Estate Sales" }),
    );
  });

  it("deletes a listing after inline confirmation", async () => {
    const user = userEvent.setup();
    setAuth({ isAuthenticated: true, principalId: "owner-principal" });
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
});
