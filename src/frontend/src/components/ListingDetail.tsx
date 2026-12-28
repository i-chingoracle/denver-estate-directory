import { Category } from "@/backend";
import {
  categoryLabel,
  formatSaleDateRange,
  websiteHref,
  websiteLabel,
} from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ListingView } from "@/types/listing";
import { ArrowLeft, ArrowUpRight, Mail, MapPin, Phone } from "lucide-react";

/** Uppercase category badge — spruce for companies, clay for upcoming sales. */
function CategoryBadge({ category }: { category: Category }) {
  const isUpcoming = category === Category.upcomingEstateSale;
  return (
    <span
      data-ocid="listing.category_badge"
      className={cn(
        "inline-flex items-center rounded-full px-3 py-1 font-mono text-[0.625rem] font-semibold uppercase tracking-[0.18em]",
        isUpcoming
          ? "bg-accent text-accent-foreground"
          : "bg-primary text-primary-foreground",
      )}
    >
      {categoryLabel(category)}
    </span>
  );
}

/** Burnt-clay "Past" marker for past-dated upcoming estate sales. */
function PastBadge() {
  return (
    <span
      data-ocid="listing.past_badge"
      className="inline-flex items-center rounded-full border border-accent/40 bg-accent/10 px-3 py-1 font-mono text-[0.625rem] font-semibold uppercase tracking-[0.18em] text-accent"
    >
      Past
    </span>
  );
}

function MetaRow({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 border-t border-border py-4 first:border-t-0 first:pt-0">
      <span className="mt-0.5 text-muted-foreground" aria-hidden="true">
        {icon}
      </span>
      <div className="min-w-0">
        <p className="label-eyebrow">{label}</p>
        <div className="mt-1 break-words text-sm text-foreground">
          {children}
        </div>
      </div>
    </div>
  );
}

export function ListingDetail({
  listing,
  backHref,
}: {
  listing: ListingView;
  /**
   * When set, the back link renders a plain anchor to this href instead of a
   * router-aware `Link`. The build-time prerender uses this so the detail view
   * can be rendered outside a router context; the client omits it.
   */
  backHref?: string;
}) {
  const isUpcoming = listing.category === Category.upcomingEstateSale;
  const saleDateLabel = isUpcoming
    ? formatSaleDateRange(listing.saleDate, listing.saleEndDate)
    : null;
  const href = websiteHref(listing.website);
  const label = websiteLabel(listing.website);

  return (
    <article
      data-ocid="listing.card"
      className="animate-fade-up rounded-lg border border-border bg-card p-6 shadow-subtle md:p-10"
    >
      <div className="flex flex-wrap items-center gap-2">
        <CategoryBadge category={listing.category} />
        {listing.isPast ? <PastBadge /> : null}
      </div>

      <h1 className="mt-5 font-display text-3xl font-semibold tracking-tight text-foreground md:text-5xl">
        {listing.businessName}
      </h1>

      <p className="mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground">
        {listing.shortDescription}
      </p>

      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          data-ocid="listing.website_link"
          className="mt-7 inline-flex items-center gap-2 rounded-md bg-primary px-5 py-3 text-sm font-medium text-primary-foreground transition-smooth hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
        >
          Visit website
          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          <span className="font-mono text-xs opacity-80">{label}</span>
        </a>
      ) : null}

      <div className="mt-9">
        <MetaRow icon={<MapPin className="h-4 w-4" />} label="Location">
          <span className="font-mono text-[0.8125rem]">{listing.location}</span>
        </MetaRow>

        {saleDateLabel ? (
          <MetaRow
            icon={<span className="font-mono text-xs">#</span>}
            label="Sale date"
          >
            <span
              data-ocid="listing.sale_date"
              className={cn(
                "font-mono text-[0.8125rem]",
                listing.isPast ? "text-muted-foreground" : "text-accent",
              )}
            >
              {saleDateLabel}
            </span>
          </MetaRow>
        ) : null}

        {listing.phone ? (
          <MetaRow icon={<Phone className="h-4 w-4" />} label="Phone">
            <a
              href={`tel:${listing.phone.replace(/[^\d+]/g, "")}`}
              data-ocid="listing.phone_link"
              className="font-mono text-[0.8125rem] text-primary underline-offset-4 transition-smooth hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {listing.phone}
            </a>
          </MetaRow>
        ) : null}

        {listing.email ? (
          <MetaRow icon={<Mail className="h-4 w-4" />} label="Email">
            <a
              href={`mailto:${listing.email}`}
              data-ocid="listing.email_link"
              className="break-all font-mono text-[0.8125rem] text-primary underline-offset-4 transition-smooth hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {listing.email}
            </a>
          </MetaRow>
        ) : null}
      </div>

      <div className="mt-9 border-t border-border pt-6">
        <a
          href={backHref ?? "/"}
          data-ocid="listing.back_link"
          className="inline-flex items-center gap-2 text-sm font-medium text-primary underline-offset-4 transition-smooth hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to the directory
        </a>
      </div>
    </article>
  );
}
