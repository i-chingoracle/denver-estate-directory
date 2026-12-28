import { ListingDetail } from "@/components/ListingDetail";
import { useListing } from "@/hooks/useListings";
import { categoryLabel } from "@/lib/format";
import { applyJsonLd, applyRouteHead } from "@/lib/head";
import { listingHead } from "@/lib/seo";
import { buildListingJsonLdGraph } from "@/lib/structured-data";
import { Route as rootRoute } from "@/routes/__root";
import { Link, createRoute } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useEffect } from "react";

/**
 * Listing detail route. The `:id` param arrives as a string and is parsed to a
 * bigint before it reaches the backend query.
 */
export const Route = createRoute({
  getParentRoute: () => rootRoute,
  path: "/listing/$id",
  component: ListingDetailPage,
});

/** Parse the route param into a backend `ListingId`, or null when malformed. */
function parseListingId(raw: string): bigint | null {
  if (!/^\d+$/.test(raw)) return null;
  try {
    return BigInt(raw);
  } catch {
    return null;
  }
}

function BackToDirectory() {
  return (
    <Link
      to="/"
      search={{ q: "", category: "all" }}
      data-ocid="listing.back_link"
      className="inline-flex items-center gap-2 text-sm font-medium text-primary underline-offset-4 transition-smooth hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      Back to the directory
    </Link>
  );
}

function DetailSkeleton() {
  const rows = Array.from({ length: 3 }, (_, i) => `detail-skeleton-${i}`);
  return (
    <div
      data-ocid="listing.loading_state"
      aria-busy="true"
      aria-live="polite"
      className="rounded-lg border border-border bg-card p-6 shadow-subtle md:p-10"
    >
      <span className="sr-only">Loading listing…</span>
      <div className="h-6 w-40 animate-pulse rounded-full bg-muted" />
      <div className="mt-5 h-10 w-3/4 animate-pulse rounded-md bg-muted" />
      <div className="mt-5 space-y-2">
        <div className="h-4 w-full animate-pulse rounded bg-muted" />
        <div className="h-4 w-5/6 animate-pulse rounded bg-muted" />
      </div>
      <div className="mt-7 h-12 w-56 animate-pulse rounded-md bg-muted" />
      <div className="mt-9 space-y-4">
        {rows.map((id) => (
          <div key={id} className="border-t border-border pt-4">
            <div className="h-3 w-24 animate-pulse rounded bg-muted" />
            <div className="mt-2 h-4 w-48 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}

function NotFoundState() {
  return (
    <div
      data-ocid="listing.not_found_state"
      className="rounded-lg border border-border bg-card p-8 text-center shadow-subtle md:p-12"
    >
      <p className="label-eyebrow">Not found</p>
      <h1 className="mt-3 font-display text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
        This listing is no longer in the ledger
      </h1>
      <p className="mx-auto mt-3 max-w-md text-sm text-muted-foreground">
        The listing you are looking for may have been removed or the link may be
        incorrect.
      </p>
      <div className="mt-7 flex justify-center">
        <BackToDirectory />
      </div>
    </div>
  );
}

function ErrorState() {
  return (
    <div
      data-ocid="listing.error_state"
      className="rounded-lg border border-border bg-card p-8 text-center shadow-subtle md:p-12"
    >
      <p className="label-eyebrow">Something went wrong</p>
      <h1 className="mt-3 font-display text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
        We could not load this listing
      </h1>
      <p className="mx-auto mt-3 max-w-md text-sm text-muted-foreground">
        Please try again in a moment, or return to the directory to keep
        browsing.
      </p>
      <div className="mt-7 flex justify-center">
        <BackToDirectory />
      </div>
    </div>
  );
}

function ListingDetailPage() {
  const { id } = Route.useParams();
  const listingId = parseListingId(id);
  const { data, isLoading, isError } = useListing(listingId);

  useEffect(() => {
    if (!data) return;
    applyRouteHead(
      listingHead({
        id: data.id,
        businessName: data.businessName,
        categoryLabel: categoryLabel(data.category),
        location: data.location,
        shortDescription: data.shortDescription,
      }),
    );
    applyJsonLd(buildListingJsonLdGraph(data));
  }, [data]);

  return (
    <section
      data-ocid="listing.page"
      className="mx-auto w-full max-w-3xl px-4 py-12 md:px-8 md:py-16"
    >
      {isLoading ? (
        <DetailSkeleton />
      ) : isError ? (
        <ErrorState />
      ) : data ? (
        <ListingDetail listing={data} />
      ) : (
        <NotFoundState />
      )}
    </section>
  );
}
