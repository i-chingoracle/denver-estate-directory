import { Category } from "@/backend";
import type { ListingInput } from "@/backend";
import { createMockActor, makeListing, renderApp } from "@/test/harness";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The fixed-admin gate contract, after admin access was hard-wired to a single
 * principal ID.
 *
 * The backend is the authority on who is admin: the frontend only renders what
 * `isCallerAdmin` reports. These tests pin the frontend half of that contract —
 * the gate admits exactly the caller the backend calls admin, denies every
 * other signed-in principal, and surfaces a `notAuthorized` mutation result
 * instead of pretending the write succeeded. The canister's own authorization
 * is exercised by the PocketIC lane, not here.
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

describe("fixed-admin gate", () => {
  beforeEach(() => {
    setAuth({});
  });

  it("admits the fixed admin principal and shows its exact ID", async () => {
    setAuth({ isAuthenticated: true, principalId: FIXED_ADMIN_PRINCIPAL });
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => []),
    });

    renderApp("/admin", actor);

    expect(await screen.findByTestId("admin.page")).toBeInTheDocument();
    expect(screen.getByTestId("admin.principal_id")).toHaveTextContent(
      FIXED_ADMIN_PRINCIPAL,
    );
    expect(screen.getByTestId("admin.form")).toBeInTheDocument();
  });

  it("denies a signed-in principal that is not the fixed admin", async () => {
    setAuth({
      isAuthenticated: true,
      principalId: "aaaaa-aa-some-other-signed-in-principal",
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
      "aaaaa-aa-some-other-signed-in-principal",
    );
  });

  it("surfaces a notAuthorized mutation result instead of a false success", async () => {
    const user = userEvent.setup();
    setAuth({ isAuthenticated: true, principalId: FIXED_ADMIN_PRINCIPAL });
    const createListing = vi.fn(async (_input: ListingInput) => ({
      __kind__: "err" as const,
      err: { __kind__: "notAuthorized" as const, notAuthorized: null },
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
      "Rejected Estate Co",
    );
    await user.type(screen.getByTestId("admin.form.location_input"), "Denver");
    await user.type(
      screen.getByTestId("admin.form.description_textarea"),
      "A listing the backend refuses.",
    );
    await user.type(
      screen.getByTestId("admin.form.website_input"),
      "https://rejected.example",
    );
    await user.click(screen.getByTestId("admin.form.submit_button"));

    await waitFor(() => {
      expect(createListing).toHaveBeenCalledTimes(1);
    });
    expect(
      await screen.findByTestId("admin.form.error_state"),
    ).toHaveTextContent("Your identity is not authorized to change listings.");
    expect(
      screen.queryByTestId("admin.form.success_state"),
    ).not.toBeInTheDocument();
  });

  it("keeps the admin tools hidden from anonymous visitors", async () => {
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

  it("still renders the directory to anonymous visitors", async () => {
    const actor = createMockActor({
      listListings: vi.fn(async () => [
        makeListing({
          id: 1n,
          businessName: "Mile High Estate Sales",
          category: Category.estateSaleCompany,
        }),
      ]),
    });

    renderApp("/", actor);

    expect(
      await screen.findByText("Mile High Estate Sales"),
    ).toBeInTheDocument();
  });
});
