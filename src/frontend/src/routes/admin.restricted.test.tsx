import { createMockActor, makeListing, renderApp } from "@/test/harness";
import { screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Characterization of the Restricted-page contract that must survive the
 * hard-wired-admin change.
 *
 * The accepted requirements are:
 *   - admin access is hard-wired to a single fixed principal, so no visitor can
 *     ever become admin;
 *   - the Restricted page is shown to signed-in non-owners and to anonymous
 *     visitors.
 *
 * These tests deliberately do NOT assert *which* principal is the owner, nor
 * the mechanism that decides it — the backend is the sole authority and the
 * PocketIC lane exercises it. They protect the observable frontend behavior
 * that must remain true:
 *
 *   - a signed-in non-owner sees the Restricted page and the admin mutation
 *     methods are never invoked, so the visitor cannot create, update, or
 *     delete listings;
 *   - the Restricted page distinguishes a signed-in non-owner from an
 *     anonymous visitor in its copy and affordances;
 *   - the fixed owner principal is admitted to the admin area.
 *
 * The backend actor is a typed local mock, so this proves the frontend gate's
 * rendering and call contract, not the canister's authorization.
 */
const FIXED_ADMIN_PRINCIPAL =
  "im2ot-funor-6frfc-q3yfe-nvcop-2dkf2-c3gch-lvhwu-4eriv-szwad-jqe";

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

describe("restricted page for non-owners", () => {
  beforeEach(() => {
    setAuth({});
  });

  it("shows the Restricted page to a signed-in non-owner and never calls an admin mutation", async () => {
    setAuth({
      isAuthenticated: true,
      principalId: "some-other-signed-in-principal",
    });
    const createListing = vi.fn(async () => {
      throw new Error("createListing must not be called for a non-owner");
    });
    const updateListing = vi.fn(async () => {
      throw new Error("updateListing must not be called for a non-owner");
    });
    const deleteListing = vi.fn(async () => {
      throw new Error("deleteListing must not be called for a non-owner");
    });
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => false),
      listListings: vi.fn(async () => [makeListing({ id: 1n })]),
      createListing,
      updateListing,
      deleteListing,
    });

    renderApp("/admin", actor);

    expect(
      await screen.findByTestId("admin.access_denied_state"),
    ).toBeInTheDocument();
    // The Restricted page is the only surface; no admin tooling mounts.
    expect(screen.queryByTestId("admin.page")).not.toBeInTheDocument();
    expect(screen.queryByTestId("admin.form")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("admin.listings_table"),
    ).not.toBeInTheDocument();

    // Give any stray effect a chance to fire before asserting the negative.
    await waitFor(() => {
      expect(actor.isCallerAdmin).toHaveBeenCalled();
    });
    expect(createListing).not.toHaveBeenCalled();
    expect(updateListing).not.toHaveBeenCalled();
    expect(deleteListing).not.toHaveBeenCalled();
  });

  it("tells a signed-in non-owner they are not the owner and offers a way back", async () => {
    setAuth({
      isAuthenticated: true,
      principalId: "some-other-signed-in-principal",
    });
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => false),
      listListings: vi.fn(async () => []),
    });

    renderApp("/admin", actor);

    expect(
      await screen.findByTestId("admin.access_denied_state"),
    ).toBeInTheDocument();
    expect(screen.getByText("Restricted")).toBeInTheDocument();
    expect(
      screen.getByText("This area is for the site owner"),
    ).toBeInTheDocument();
    // A signed-in non-owner is offered the directory, not a sign-in button.
    expect(
      screen.getByTestId("admin.back_to_directory_link"),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId("admin.sign_in_button"),
    ).not.toBeInTheDocument();
  });

  it("shows the sign-in prompt to an anonymous visitor instead of the non-owner copy", async () => {
    const actor = createMockActor({
      listListings: vi.fn(async () => []),
    });

    renderApp("/admin", actor);

    expect(
      await screen.findByTestId("admin.access_denied_state"),
    ).toBeInTheDocument();
    expect(screen.getByText("Restricted")).toBeInTheDocument();
    expect(screen.getByText("Sign in to manage listings")).toBeInTheDocument();
    expect(screen.getByTestId("admin.sign_in_button")).toBeInTheDocument();
    expect(
      screen.queryByTestId("admin.back_to_directory_link"),
    ).not.toBeInTheDocument();
  });

  it("admits the fixed owner principal to the admin area", async () => {
    setAuth({ isAuthenticated: true, principalId: FIXED_ADMIN_PRINCIPAL });
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => []),
    });

    renderApp("/admin", actor);

    expect(await screen.findByTestId("admin.page")).toBeInTheDocument();
    expect(screen.getByTestId("admin.form")).toBeInTheDocument();
    expect(screen.getByTestId("admin.principal_id")).toHaveTextContent(
      FIXED_ADMIN_PRINCIPAL,
    );
    expect(
      screen.queryByTestId("admin.access_denied_state"),
    ).not.toBeInTheDocument();
  });
});
