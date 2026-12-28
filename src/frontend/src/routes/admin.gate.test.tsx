import { createMockActor, renderApp } from "@/test/harness";
import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Characterization of the admin access gate's stable contract, ahead of the
 * change that hard-wires admin to a single fixed principal ID.
 *
 * These tests deliberately do NOT assert *which* principal becomes admin, nor
 * the "first caller of `_initialize_access_control` wins" mechanism that the
 * change replaces. They protect the behavior that must survive it:
 *
 *   - the admin page displays the signed-in principal ID;
 *   - a signed-in principal the backend does not recognize as admin is denied
 *     and never sees the admin tools;
 *   - the gate shows a neutral loading state while the admin check is pending,
 *     so admin tools never flash for a non-owner.
 *
 * The backend actor is a typed local mock, so this proves the frontend gate's
 * rendering contract, not the canister's authorization.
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

describe("admin access gate", () => {
  beforeEach(() => {
    setAuth({});
  });

  it("displays the exact signed-in principal ID to the owner", async () => {
    const principalId = "ryjl3-tyaaa-aaaaa-aaaba-cai-owner-principal-7f3k2";
    setAuth({ isAuthenticated: true, principalId });
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => []),
    });

    renderApp("/admin", actor);

    expect(await screen.findByTestId("admin.page")).toBeInTheDocument();
    expect(screen.getByTestId("admin.principal_id")).toHaveTextContent(
      principalId,
    );
    // The copy affordance is enabled only when a principal is present.
    expect(screen.getByTestId("admin.copy_principal_button")).toBeEnabled();
  });

  it("admits the caller the backend reports as admin, not a hard-coded one", async () => {
    // The backend is the sole authority on who is admin, so the gate must
    // follow its `isCallerAdmin` answer rather than compare the signed-in
    // principal against any literal. This principal is deliberately not the
    // owner literal the backend compares against; the mock reports it as admin
    // and the gate must admit it.
    const reportedAdminPrincipal =
      "qoctq-gwae5-6frfc-q3yfe-nvcop-2dkf2-c3gch-lvhwu-4eriv-szwad-owner2";
    setAuth({ isAuthenticated: true, principalId: reportedAdminPrincipal });
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => []),
    });

    renderApp("/admin", actor);

    expect(await screen.findByTestId("admin.page")).toBeInTheDocument();
    expect(screen.getByTestId("admin.principal_id")).toHaveTextContent(
      reportedAdminPrincipal,
    );
    expect(screen.getByTestId("admin.form")).toBeInTheDocument();
  });

  it("denies a signed-in principal the backend does not recognize as admin", async () => {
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
    expect(screen.queryByTestId("admin.page")).not.toBeInTheDocument();
    expect(screen.queryByTestId("admin.form")).not.toBeInTheDocument();
    // The Restricted page still shows the caller's own principal so the owner
    // can read the identity this origin produced, even when the check rejects it.
    expect(screen.getByTestId("admin.principal_id")).toHaveTextContent(
      "some-other-signed-in-principal",
    );
  });

  it("shows a neutral loading state, not admin tools, while the admin check is pending", async () => {
    setAuth({
      isAuthenticated: true,
      principalId: "pending-check-principal",
    });
    const actor = createMockActor({
      // Never settles, so the gate stays in its checking state.
      isCallerAdmin: vi.fn(() => new Promise<boolean>(() => {})),
      listListings: vi.fn(async () => []),
    });

    renderApp("/admin", actor);

    expect(
      await screen.findByTestId("admin.loading_state"),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("admin.page")).not.toBeInTheDocument();
    expect(screen.queryByTestId("admin.form")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("admin.access_denied_state"),
    ).not.toBeInTheDocument();
  });

  it("shows the sign-in prompt to anonymous visitors", async () => {
    const actor = createMockActor({
      listListings: vi.fn(async () => []),
    });

    renderApp("/admin", actor);

    expect(
      await screen.findByTestId("admin.access_denied_state"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("admin.sign_in_button")).toBeInTheDocument();
    expect(screen.queryByTestId("admin.page")).not.toBeInTheDocument();
  });
});
