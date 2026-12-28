import { Category } from "@/backend";
import { DirectoryFilters } from "@/components/DirectoryFilters";
import { ListingCard } from "@/components/ListingCard";
import { ListingGridSkeleton } from "@/components/ListingGridSkeleton";
import { useListings } from "@/hooks/useListings";
import { matchesKeyword, toListingDisplay } from "@/lib/format";
import { applyJsonLd, applyRouteHead } from "@/lib/head";
import { directoryHead } from "@/lib/seo";
import { buildDirectoryJsonLd } from "@/lib/structured-data";
import { Route as rootRoute } from "@/routes/__root";
import type { CategoryFilter } from "@/types/listing";
import { createRoute, useNavigate } from "@tanstack/react-router";
import { SearchX } from "lucide-react";
import { useEffect, useMemo } from "react";

export interface DirectorySearch {
  q: string;
  category: "all" | Category;
}

/**
 * Public directory route shell. The page body is owned by the directory page
 * task; this file owns the route registration and its URL search contract so
 * filter and keyword state stay shareable and survive refresh.
 */
export const Route = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  validateSearch: (search: Record<string, unknown>): DirectorySearch => {
    const rawCategory = search.category;
    const category: "all" | Category =
      rawCategory === Category.estateSaleCompany ||
      rawCategory === Category.upcomingEstateSale
        ? rawCategory
        : "all";
    return {
      q: typeof search.q === "string" ? search.q : "",
      category,
    };
  },
  component: DirectoryPage,
});

function DirectoryPage() {
  const { q, category } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const { data, isLoading, isError, refetch } = useListings();

  const listings = useMemo(() => (data ?? []).map(toListingDisplay), [data]);

  useEffect(() => {
    applyRouteHead(directoryHead());
  }, []);

  useEffect(() => {
    if (!data) return;
    applyJsonLd([buildDirectoryJsonLd(data)]);
  }, [data]);

  const visible = useMemo(
    () =>
      listings.filter(
        (listing) =>
          (category === "all" || listing.category === category) &&
          matchesKeyword(listing, q),
      ),
    [listings, category, q],
  );

  const hasFilters = q.trim() !== "" || category !== "all";

  function setKeyword(keyword: string) {
    void navigate({
      search: (prev) => ({ ...prev, q: keyword }),
      replace: true,
    });
  }

  function setCategory(next: CategoryFilter) {
    void navigate({
      search: (prev) => ({ ...prev, category: next }),
      replace: true,
    });
  }

  function clearFilters() {
    void navigate({ search: { q: "", category: "all" }, replace: true });
  }

  return (
    <section data-ocid="directory.page" className="w-full">
      <div className="border-b border-border bg-muted/40 paper-grain">
        <div className="mx-auto w-full max-w-6xl px-4 py-16 text-center md:px-8 md:py-24">
          <p className="label-eyebrow">Denver Metro Directory</p>
          <h1 className="mx-auto mt-4 max-w-3xl text-balance font-display text-4xl font-semibold tracking-tight text-foreground md:text-6xl">
            Estate Sales &amp; Services in the Denver Metro
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-base text-muted-foreground">
            Browse trusted estate sale companies and upcoming sales across
            Denver, Colorado — no account needed.
          </p>

          <DirectoryFilters
            keyword={q}
            category={category}
            onKeywordChange={setKeyword}
            onCategoryChange={setCategory}
          />
        </div>
      </div>

      <div className="mx-auto w-full max-w-6xl px-4 py-12 md:px-8 md:py-16">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
            {hasFilters ? "Matching listings" : "All listings"}
          </h2>
          {!isLoading && !isError ? (
            <p
              data-ocid="directory.result_count"
              className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground"
            >
              {visible.length} {visible.length === 1 ? "listing" : "listings"}
            </p>
          ) : null}
        </div>

        <div className="mt-8">
          {isLoading ? (
            <ListingGridSkeleton />
          ) : isError ? (
            <div
              data-ocid="directory.error_state"
              className="flex flex-col items-center gap-4 rounded-lg border border-border bg-card px-6 py-16 text-center shadow-subtle"
            >
              <h3 className="font-display text-xl font-semibold text-foreground">
                We couldn&apos;t load the directory
              </h3>
              <p className="max-w-md text-sm text-muted-foreground">
                Something went wrong reaching the listing service. Try again in
                a moment.
              </p>
              <button
                type="button"
                onClick={() => void refetch()}
                data-ocid="directory.retry_button"
                className="inline-flex h-10 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-smooth hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Retry
              </button>
            </div>
          ) : visible.length === 0 ? (
            <div
              data-ocid="directory.empty_state"
              className="flex flex-col items-center gap-4 rounded-lg border border-dashed border-border bg-card px-6 py-16 text-center"
            >
              <span className="flex size-12 items-center justify-center rounded-full bg-secondary text-muted-foreground">
                <SearchX aria-hidden="true" className="size-6" />
              </span>
              <h3 className="font-display text-xl font-semibold text-foreground">
                No listings match your search
              </h3>
              <p className="max-w-md text-sm text-muted-foreground">
                {hasFilters
                  ? "Try a different keyword or clear the category filter to see every Denver metro listing."
                  : "No listings have been published yet. Check back soon."}
              </p>
              {hasFilters ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  data-ocid="directory.clear_filters_button"
                  className="inline-flex h-10 items-center rounded-md border border-input bg-background px-4 text-sm font-medium text-foreground transition-smooth hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Clear filters
                </button>
              ) : null}
            </div>
          ) : (
            <div
              data-ocid="directory.list"
              className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3"
            >
              {visible.map((listing, index) => (
                <ListingCard
                  key={listing.id.toString()}
                  listing={listing}
                  index={index}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
