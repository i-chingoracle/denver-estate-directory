import { QueryClient } from "@tanstack/react-query";

/**
 * Shared React Query client for the directory. Listings change rarely, so
 * cached data stays fresh for a minute and refetches on window focus.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      refetchOnWindowFocus: true,
      retry: 1,
    },
  },
});

export const queryKeys = {
  listings: ["listings"] as const,
  /** Prefix for every single-listing query, so a restore can invalidate them all. */
  listingRoot: ["listing"] as const,
  listing: (id: bigint) => ["listing", id.toString()] as const,
  callerAdmin: ["callerAdmin"] as const,
  callerRole: ["callerRole"] as const,
};
