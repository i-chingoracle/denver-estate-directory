import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { ListingDisplay } from "@/types/listing";
import { Link } from "@tanstack/react-router";
import { MapPin } from "lucide-react";

interface ListingCardProps {
  listing: ListingDisplay;
  /** Position in the rendered grid, used for the staggered entrance delay. */
  index: number;
  /**
   * When set, the card renders a plain anchor to this href instead of a
   * router-aware `Link`. The build-time prerender uses this so the card can be
   * rendered outside a router context; the client omits it.
   */
  href?: string;
}

/**
 * A single directory listing typeset like a classified ad: category badge,
 * serif business name, two-line description, and a monospaced meta rail.
 */
export function ListingCard({ listing, index, href }: ListingCardProps) {
  const isUpcoming = listing.category === "upcomingEstateSale";
  const showPast = isUpcoming && listing.isPast;

  const cardClassName = cn(
    "group flex animate-fade-up flex-col rounded-lg border border-border bg-card p-6 shadow-subtle",
    "transition-smooth hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-elevated",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
  );
  const cardStyle = { animationDelay: `${Math.min(index, 11) * 40}ms` };
  const cardOcid = `directory.item.${index + 1}`;
  const cardLabel = `View details for ${listing.businessName}`;

  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <Badge
          variant="outline"
          className="rounded-full border-transparent bg-secondary px-2.5 py-1 font-mono text-[0.625rem] font-medium uppercase tracking-[0.14em] text-secondary-foreground"
        >
          {listing.categoryLabel}
        </Badge>
        {showPast ? (
          <Badge
            variant="outline"
            className="shrink-0 rounded-full border-transparent bg-accent px-2.5 py-1 font-mono text-[0.625rem] font-medium uppercase tracking-[0.14em] text-accent-foreground"
          >
            Past
          </Badge>
        ) : null}
      </div>

      <h3 className="mt-4 font-display text-xl font-semibold leading-snug tracking-tight text-foreground">
        {listing.businessName}
      </h3>

      <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
        {listing.shortDescription}
      </p>

      <div className="mt-auto flex items-center justify-between gap-3 border-t border-border pt-4 font-mono text-xs text-muted-foreground">
        <span className="flex min-w-0 items-center gap-1.5">
          <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="truncate">{listing.location}</span>
        </span>
        {isUpcoming && listing.saleDateRangeLabel ? (
          <time
            dateTime={listing.saleDateInput}
            className={cn(
              "shrink-0 whitespace-nowrap",
              showPast ? "text-muted-foreground" : "text-accent",
            )}
          >
            {listing.saleDateRangeLabel}
          </time>
        ) : null}
      </div>
    </>
  );

  if (href) {
    return (
      <a
        href={href}
        data-ocid={cardOcid}
        aria-label={cardLabel}
        style={cardStyle}
        className={cardClassName}
      >
        {body}
      </a>
    );
  }

  return (
    <Link
      to="/listing/$id"
      params={{ id: listing.id.toString() }}
      data-ocid={cardOcid}
      aria-label={cardLabel}
      style={cardStyle}
      className={cardClassName}
    >
      {body}
    </Link>
  );
}
