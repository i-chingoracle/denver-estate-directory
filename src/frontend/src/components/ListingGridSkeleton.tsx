import { Skeleton } from "@/components/ui/skeleton";

/** Layout-matched placeholder shown while the directory query resolves. */
export function ListingGridSkeleton({ count = 6 }: { count?: number }) {
  const ids = Array.from({ length: count }, (_, i) => `listing-skeleton-${i}`);
  return (
    <div
      data-ocid="directory.loading_state"
      className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3"
      aria-busy="true"
      aria-live="polite"
    >
      {ids.map((id) => (
        <div
          key={id}
          className="flex flex-col gap-4 rounded-lg border border-border bg-card p-6 shadow-subtle"
        >
          <Skeleton className="h-5 w-32 rounded-full" />
          <Skeleton className="h-7 w-3/4" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <div className="mt-4 flex items-center justify-between border-t border-border pt-4">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-3 w-20" />
          </div>
        </div>
      ))}
    </div>
  );
}
