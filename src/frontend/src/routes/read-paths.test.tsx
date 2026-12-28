import {
  createMockActor,
  makeListing,
  renderApp,
  sampleListings,
} from "@/test/harness";
import { screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Characterization of the three read paths the acceptance criteria name, at the
 * frontend consumer seam.
 *
 * The accepted requirement is that every read operation is served by a query
 * call rather than an update call. The frontend cannot choose the call kind —
 * the Candid annotation does, and `backend-query-dispatch.test.ts` pins that —
 * but the frontend does choose *which* method each read path invokes. A read
 * path that reached for a mutation would be an update call no matter what the
 * IDL says, so this protects the other half of the contract:
 *
 *   - browsing the directory reads through `listListings`;
 *   - opening a listing detail reads through `getListing` with the id parsed
 *     from the URL;
 *   - checking admin access reads through `isCallerAdmin`;
 *   - none of the three read paths invokes `createListing`, `updateListing`, or
 *     `deleteListing`.
 *
 * The backend actor is a typed local mock, so this proves the frontend's call
 * contract, not the canister's dispatch. The IDL annotations are asserted
 * separately, and the real methods are exercised by the PocketIC lane.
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

/** Assert no admin mutation was dispatched by a read path. */
function expectNoMutations(actor: ReturnType<typeof createMockActor>) {
  expect(actor.createListing).not.toHaveBeenCalled();
  expect(actor.updateListing).not.toHaveBeenCalled();
  expect(actor.deleteListing).not.toHaveBeenCalled();
}

describe("read paths use read methods only", () => {
  beforeEach(() => {
    setAuth({});
  });

  it("browses the directory through listListings and no mutation", async () => {
    const listListings = vi.fn(async () => sampleListings());
    const actor = createMockActor({ listListings });

    renderApp("/", actor);

    expect(
      await screen.findByText("Mile High Estate Sales"),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(listListings).toHaveBeenCalledTimes(1);
    });
    expectNoMutations(actor);
  });

  it("opens a listing detail through getListing with the URL id and no mutation", async () => {
    const getListing = vi.fn(async () =>
      makeListing({ id: 7n, businessName: "Detail Read Co" }),
    );
    const actor = createMockActor({ getListing });

    renderApp("/listing/7", actor);

    expect(
      await screen.findByRole("heading", { name: "Detail Read Co" }),
    ).toBeInTheDocument();
    expect(getListing).toHaveBeenCalledWith(7n);
    // The detail route reads one listing; it does not list the directory.
    expect(actor.listListings).not.toHaveBeenCalled();
    expectNoMutations(actor);
  });

  it("checks admin access through isCallerAdmin and no mutation", async () => {
    setAuth({ isAuthenticated: true, principalId: "owner-principal" });
    const isCallerAdmin = vi.fn(async () => true);
    const actor = createMockActor({
      isCallerAdmin,
      listListings: vi.fn(async () => []),
    });

    renderApp("/admin", actor);

    expect(await screen.findByTestId("admin.page")).toBeInTheDocument();
    await waitFor(() => {
      expect(isCallerAdmin).toHaveBeenCalled();
    });
    expectNoMutations(actor);
  });

  it("denies a non-owner without dispatching a mutation", async () => {
    setAuth({ isAuthenticated: true, principalId: "non-owner-principal" });
    const isCallerAdmin = vi.fn(async () => false);
    const actor = createMockActor({
      isCallerAdmin,
      listListings: vi.fn(async () => []),
    });

    renderApp("/admin", actor);

    expect(
      await screen.findByTestId("admin.access_denied_state"),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(isCallerAdmin).toHaveBeenCalled();
    });
    expectNoMutations(actor);
  });
});
