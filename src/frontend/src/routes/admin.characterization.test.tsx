import { createMockActor, renderApp } from "@/test/harness";
import { Principal } from "@icp-sdk/core/principal";
import { screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Characterization of the behavior the hard-wired-admin change must preserve.
 *
 * The accepted requirements are:
 *   - the existing owner principal is recognized as admin;
 *   - a signed-in non-owner sees the Restricted page with their signed-in
 *     principal id displayed.
 *
 * The change intentionally adds a second principal to the backend allow-list,
 * so these tests deliberately do NOT assert how many principals are accepted,
 * nor that any particular non-owner is permanently rejected. They protect the
 * observable frontend contract that must survive the change:
 *
 *   - the gate admits the caller the backend reports as admin, and the existing
 *     owner literal is a valid, non-anonymous principal;
 *   - the Restricted page renders the signed-in non-owner's exact principal id;
 *   - an anonymous visitor gets the sign-in prompt and no principal panel;
 *   - a non-owner never reaches the admin mutation methods.
 *
 * The backend actor is a typed local mock, so this proves the frontend gate's
 * rendering and call contract, not the canister's authorization. The canister's
 * own allow-list is exercised by the PocketIC lane.
 */
const EXISTING_OWNER_PRINCIPAL =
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

describe("hard-wired admin characterization", () => {
  beforeEach(() => {
    setAuth({});
  });

  it("keeps the existing owner principal a valid, non-anonymous principal", () => {
    const principal = Principal.fromText(EXISTING_OWNER_PRINCIPAL);
    expect(principal.isAnonymous()).toBe(false);
    expect(principal.toText()).toBe(EXISTING_OWNER_PRINCIPAL);
  });

  it("admits the existing owner principal to the admin area", async () => {
    setAuth({
      isAuthenticated: true,
      principalId: EXISTING_OWNER_PRINCIPAL,
    });
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => []),
    });

    renderApp("/admin", actor);

    expect(await screen.findByTestId("admin.page")).toBeInTheDocument();
    expect(screen.getByTestId("admin.form")).toBeInTheDocument();
    expect(screen.getByTestId("admin.principal_id")).toHaveTextContent(
      EXISTING_OWNER_PRINCIPAL,
    );
    expect(
      screen.queryByTestId("admin.access_denied_state"),
    ).not.toBeInTheDocument();
  });

  it("shows a signed-in non-owner the Restricted page with their exact principal id", async () => {
    const nonOwnerPrincipal = "ryjl3-tyaaa-aaaaa-aaaba-cai-non-owner-9x2k";
    setAuth({ isAuthenticated: true, principalId: nonOwnerPrincipal });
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
    // The signed-in principal id is displayed verbatim so the owner can read
    // the identity this origin produced.
    expect(screen.getByTestId("admin.principal_id")).toHaveTextContent(
      nonOwnerPrincipal,
    );
    // The admin tools never mount for a non-owner.
    expect(screen.queryByTestId("admin.page")).not.toBeInTheDocument();
    expect(screen.queryByTestId("admin.form")).not.toBeInTheDocument();
  });

  it("never calls an admin mutation for a signed-in non-owner", async () => {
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
      listListings: vi.fn(async () => []),
      createListing,
      updateListing,
      deleteListing,
    });

    renderApp("/admin", actor);

    await screen.findByTestId("admin.access_denied_state");
    await waitFor(() => {
      expect(actor.isCallerAdmin).toHaveBeenCalled();
    });
    expect(createListing).not.toHaveBeenCalled();
    expect(updateListing).not.toHaveBeenCalled();
    expect(deleteListing).not.toHaveBeenCalled();
  });

  it("shows the sign-in prompt, not a principal panel, to an anonymous visitor", async () => {
    const actor = createMockActor({
      listListings: vi.fn(async () => []),
    });

    renderApp("/admin", actor);

    expect(
      await screen.findByTestId("admin.access_denied_state"),
    ).toBeInTheDocument();
    expect(screen.getByText("Sign in to manage listings")).toBeInTheDocument();
    expect(screen.getByTestId("admin.sign_in_button")).toBeInTheDocument();
    // No signed-in principal exists, so no principal panel is rendered.
    expect(screen.queryByTestId("admin.principal_id")).not.toBeInTheDocument();
  });
});
