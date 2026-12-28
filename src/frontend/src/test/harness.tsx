import { Category } from "@/backend";
import type {
  ListingId,
  ListingInput,
  ListingView,
  Result,
  Result_1,
  Result_2,
} from "@/backend";
import { Route as rootRoute } from "@/routes/__root";
import { Route as adminRoute } from "@/routes/admin";
import { Route as indexRoute } from "@/routes/index";
import { Route as listingRoute } from "@/routes/listing.$id";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  RouterProvider,
  createMemoryHistory,
  createRouter,
} from "@tanstack/react-router";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { vi } from "vitest";

/**
 * The app reaches the canister through `useActor` from the core-infrastructure
 * package. Mocking that one hook at the module boundary lets every route run
 * against a typed local actor without an HttpAgent or a real canister.
 *
 * `useInternetIdentity` is mocked to an anonymous, signed-out state so the
 * default `useAuth` works; the admin suite overrides `@/hooks/useAuth` itself
 * to drive the gate.
 */
const actorRef: { current: MockBackendActor | null } = { current: null };

vi.mock("@caffeineai/core-infrastructure", () => ({
  useActor: () => ({ actor: actorRef.current, isFetching: false }),
  useInternetIdentity: () => ({
    identity: null,
    login: vi.fn(),
    clear: vi.fn(),
    isAuthenticated: false,
    isInitializing: false,
    isLoggingIn: false,
    isLoginError: false,
    loginError: null,
  }),
}));

/**
 * The subset of the generated `Backend` actor the directory UI actually calls.
 * Typing the mock against the app's own exported types keeps the seam honest:
 * a signature change in the generated bindings breaks this file at
 * type-check time rather than silently at runtime.
 */
export interface MockBackendActor {
  listListings: () => Promise<ListingView[]>;
  getListing: (id: ListingId) => Promise<ListingView | null>;
  isCallerAdmin: () => Promise<boolean>;
  createListing: (input: ListingInput) => Promise<Result>;
  updateListing: (id: ListingId, input: ListingInput) => Promise<Result>;
  deleteListing: (id: ListingId) => Promise<Result_1>;
  exportBackup: () => Promise<Result_2>;
  importBackup: (document: string) => Promise<Result_1>;
}

/** A fully typed actor mock with every method stubbed to a safe default. */
export function createMockActor(
  overrides: Partial<MockBackendActor> = {},
): MockBackendActor {
  return {
    listListings: vi.fn(async () => []),
    getListing: vi.fn(async () => null),
    isCallerAdmin: vi.fn(async () => false),
    createListing: vi.fn(async () => {
      throw new Error("createListing not stubbed");
    }),
    updateListing: vi.fn(async () => {
      throw new Error("updateListing not stubbed");
    }),
    deleteListing: vi.fn(async () => {
      throw new Error("deleteListing not stubbed");
    }),
    exportBackup: vi.fn(async () => {
      throw new Error("exportBackup not stubbed");
    }),
    importBackup: vi.fn(async () => {
      throw new Error("importBackup not stubbed");
    }),
    ...overrides,
  };
}

/**
 * Build a `ListingView` fixture. `isPast` is derived the same way the backend
 * derives it — an upcoming sale dated before today — so fixtures stay
 * internally consistent without every test spelling it out.
 */
export function makeListing(
  overrides: Partial<ListingView> & { id: ListingId },
): ListingView {
  const category = overrides.category ?? Category.estateSaleCompany;
  const saleDate = overrides.saleDate;
  const isPast =
    overrides.isPast ??
    (category === Category.upcomingEstateSale &&
      saleDate !== undefined &&
      saleDate < "2026-09-20");
  return {
    id: overrides.id,
    businessName: overrides.businessName ?? "Sample Business",
    category,
    shortDescription:
      overrides.shortDescription ??
      "A sample Denver metro estate sale listing.",
    website: overrides.website ?? "https://example.com",
    phone: overrides.phone,
    email: overrides.email,
    location: overrides.location ?? "Denver, CO",
    saleDate,
    saleEndDate: overrides.saleEndDate,
    isPast,
    createdAt: overrides.createdAt ?? 1_700_000_000_000_000_000n,
  };
}

/** A small, realistic set of sample listings mirroring the backend seed. */
export function sampleListings(): ListingView[] {
  return [
    makeListing({
      id: 1n,
      businessName: "Mile High Estate Sales",
      category: Category.estateSaleCompany,
      shortDescription:
        "Full-service estate liquidation company serving Denver, Aurora, and Lakewood.",
      website: "https://milehighestatesales.com",
      phone: "303-555-0142",
      email: "info@milehighestatesales.com",
      location: "Washington Park, Denver",
    }),
    makeListing({
      id: 2n,
      businessName: "Cherry Creek Estate Sale",
      category: Category.upcomingEstateSale,
      shortDescription:
        "Three-day sale featuring mid-century furniture and vintage vinyl.",
      website: "https://cherrycreekestatesale.com",
      phone: "303-555-0177",
      location: "Cherry Creek, Denver",
      saleDate: "2026-10-03",
    }),
    makeListing({
      id: 3n,
      businessName: "Boulder Turnpike Estate Sale",
      category: Category.upcomingEstateSale,
      shortDescription:
        "Weekend estate sale with tools and garden equipment from a Broomfield ranch home.",
      website: "https://boulderturnpikeestates.com",
      location: "Broomfield",
      saleDate: "2026-08-22",
    }),
  ];
}

/**
 * Render the real route tree at a given URL with a fresh query client and a
 * memory history, so URL search state is exercised exactly as the app uses it.
 */
export function renderApp(
  initialPath: string,
  actor: MockBackendActor,
): ReturnType<typeof render> {
  actorRef.current = actor;
  const testQueryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: 0, refetchOnWindowFocus: false },
      mutations: { retry: false },
    },
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute, listingRoute, adminRoute]),
    context: { queryClient: testQueryClient },
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });

  const element: ReactElement = (
    <QueryClientProvider client={testQueryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );

  return render(element);
}
