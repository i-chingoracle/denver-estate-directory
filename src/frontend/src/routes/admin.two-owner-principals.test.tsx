import { createMockActor, renderApp } from "@/test/harness";
import { screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The two-principal fixed allow-list, from the frontend's side.
 *
 * The accepted change widened the backend's hard-wired owner set from one
 * principal to two. The backend remains the sole authority on who is admin —
 * the frontend only renders what `isCallerAdmin` reports — so these tests pin
 * the frontend half of the contract for the newly accepted second principal:
 *
 *   - the secondary owner principal is admitted to the admin area when the
 *     backend reports it as admin, and its exact id is displayed;
 *   - a principal outside the two-literal allow-list is denied and sees the
 *     Restricted page with its own signed-in id;
 *   - the gate follows the backend's answer rather than comparing the signed-in
 *     principal against either literal.
 *
 * The backend actor is a typed local mock, so this proves the frontend gate's
 * rendering and call contract, not the canister's authorization. The canister's
 * own allow-list is exercised by the PocketIC lane.
 */
const PRIMARY_OWNER_PRINCIPAL =
  "im2ot-funor-6frfc-q3yfe-nvcop-2dkf2-c3gch-lvhwu-4eriv-szwad-jqe";
const SECONDARY_OWNER_PRINCIPAL =
  "x4dnw-x7vaq-x2pj2-e5psk-uesjz-zpjto-4sxfc-3amcp-3zfw3-pcs3n-tae";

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

describe("two-principal fixed allow-list", () => {
  beforeEach(() => {
    setAuth({});
  });

  it("admits the secondary owner principal and shows its exact id", async () => {
    setAuth({
      isAuthenticated: true,
      principalId: SECONDARY_OWNER_PRINCIPAL,
    });
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => []),
    });

    renderApp("/admin", actor);

    expect(await screen.findByTestId("admin.page")).toBeInTheDocument();
    expect(screen.getByTestId("admin.form")).toBeInTheDocument();
    expect(screen.getByTestId("admin.principal_id")).toHaveTextContent(
      SECONDARY_OWNER_PRINCIPAL,
    );
    expect(
      screen.queryByTestId("admin.access_denied_state"),
    ).not.toBeInTheDocument();
  });

  it("admits the primary owner principal and shows its exact id", async () => {
    setAuth({ isAuthenticated: true, principalId: PRIMARY_OWNER_PRINCIPAL });
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => []),
    });

    renderApp("/admin", actor);

    expect(await screen.findByTestId("admin.page")).toBeInTheDocument();
    expect(screen.getByTestId("admin.principal_id")).toHaveTextContent(
      PRIMARY_OWNER_PRINCIPAL,
    );
  });

  it("denies a principal outside the two-literal allow-list and shows its id", async () => {
    const outsider = "ryjl3-tyaaa-aaaaa-aaaba-cai-outside-allow-list";
    setAuth({ isAuthenticated: true, principalId: outsider });
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => false),
      listListings: vi.fn(async () => []),
    });

    renderApp("/admin", actor);

    expect(
      await screen.findByTestId("admin.access_denied_state"),
    ).toBeInTheDocument();
    expect(screen.getByText("Restricted")).toBeInTheDocument();
    expect(screen.queryByTestId("admin.page")).not.toBeInTheDocument();
    expect(screen.queryByTestId("admin.form")).not.toBeInTheDocument();
    // The Restricted page still shows the signed-in principal id verbatim.
    expect(screen.getByTestId("admin.principal_id")).toHaveTextContent(
      outsider,
    );
  });

  it("follows the backend's isCallerAdmin answer rather than either literal", async () => {
    // A principal that is neither fixed literal is admitted because the backend
    // reports it as admin: the gate must not compare against the literals.
    const reportedAdmin = "qoctq-gwae5-6frfc-q3yfe-nvcop-2dkf2-c3gch-lvhwu";
    setAuth({ isAuthenticated: true, principalId: reportedAdmin });
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => []),
    });

    renderApp("/admin", actor);

    expect(await screen.findByTestId("admin.page")).toBeInTheDocument();
    expect(screen.getByTestId("admin.principal_id")).toHaveTextContent(
      reportedAdmin,
    );
  });

  it("never calls an admin mutation for a principal outside the allow-list", async () => {
    setAuth({
      isAuthenticated: true,
      principalId: "some-other-signed-in-principal",
    });
    const createListing = vi.fn(async () => {
      throw new Error("createListing must not be called for a non-owner");
    });
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => false),
      listListings: vi.fn(async () => []),
      createListing,
    });

    renderApp("/admin", actor);

    await screen.findByTestId("admin.access_denied_state");
    await waitFor(() => {
      expect(actor.isCallerAdmin).toHaveBeenCalled();
    });
    expect(createListing).not.toHaveBeenCalled();
  });
});
