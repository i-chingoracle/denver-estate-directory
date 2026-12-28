import { Category } from "@/backend";
import type {
  ListingDisplay,
  ListingFormValues,
  ListingInput,
  ListingView,
} from "@/types/listing";

export const CATEGORY_LABELS: Record<Category, string> = {
  [Category.estateSaleCompany]: "Estate Sale Company",
  [Category.upcomingEstateSale]: "Upcoming Estate Sale",
};

export const CATEGORY_FILTERS: Array<{
  value: "all" | Category;
  label: string;
}> = [
  { value: "all", label: "All" },
  {
    value: Category.estateSaleCompany,
    label: CATEGORY_LABELS[Category.estateSaleCompany],
  },
  {
    value: Category.upcomingEstateSale,
    label: CATEGORY_LABELS[Category.upcomingEstateSale],
  },
];

export function categoryLabel(category: Category): string {
  return CATEGORY_LABELS[category] ?? "Listing";
}

/**
 * Motoko `Time.now()` values are nanosecond bigints. Convert through one
 * shared helper before any JavaScript `Date` operation.
 */
export function timestampToDate(timestamp: bigint): Date | null {
  const date = new Date(Number(timestamp / 1_000_000n));
  return Number.isNaN(date.getTime()) ? null : date;
}

const SALE_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

/** Parse a `yyyy-mm-dd` sale date without timezone drift. */
export function parseSaleDate(value: string | undefined): Date | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatSaleDate(value: string | undefined): string | null {
  const date = parseSaleDate(value);
  return date ? SALE_DATE_FORMATTER.format(date) : null;
}

/**
 * Render a sale date range, e.g. "Sat, Oct 3 – Mon, Oct 5". Falls back to the
 * start date alone when no end date is set, and to null when neither is set.
 */
export function formatSaleDateRange(
  start: string | undefined,
  end: string | undefined,
): string | null {
  const startLabel = formatSaleDate(start);
  if (!startLabel) return null;
  const endLabel = formatSaleDate(end);
  if (!endLabel || endLabel === startLabel) return startLabel;
  return `${startLabel} – ${endLabel}`;
}

/** Normalize a website value into a safe absolute href. */
export function websiteHref(website: string): string {
  const trimmed = website.trim();
  if (!trimmed) return "";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

/** Strip the protocol for compact display, e.g. "milehighledger.com". */
export function websiteLabel(website: string): string {
  return website
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/$/, "");
}

export function toListingDisplay(listing: ListingView): ListingDisplay {
  return {
    ...listing,
    categoryLabel: categoryLabel(listing.category),
    saleDateLabel: formatSaleDate(listing.saleDate),
    saleDateInput: listing.saleDate ?? "",
    saleDateRangeLabel: formatSaleDateRange(
      listing.saleDate,
      listing.saleEndDate,
    ),
    saleEndDateInput: listing.saleEndDate ?? "",
  };
}

export function emptyListingForm(
  category: Category = Category.estateSaleCompany,
): ListingFormValues {
  return {
    businessName: "",
    category,
    shortDescription: "",
    website: "",
    phone: "",
    email: "",
    location: "",
    saleDate: "",
    saleEndDate: "",
  };
}

export function listingToForm(listing: ListingView): ListingFormValues {
  return {
    businessName: listing.businessName,
    category: listing.category,
    shortDescription: listing.shortDescription,
    website: listing.website,
    phone: listing.phone ?? "",
    email: listing.email ?? "",
    location: listing.location,
    saleDate: listing.saleDate ?? "",
    saleEndDate: listing.saleEndDate ?? "",
  };
}

/** Convert form values into the backend input shape, dropping blank optionals. */
export function formToInput(values: ListingFormValues): ListingInput {
  const phone = values.phone.trim();
  const email = values.email.trim();
  const saleDate = values.saleDate.trim();
  const saleEndDate = values.saleEndDate.trim();
  return {
    businessName: values.businessName.trim(),
    category: values.category,
    shortDescription: values.shortDescription.trim(),
    website: values.website.trim(),
    location: values.location.trim(),
    phone: phone ? phone : undefined,
    email: email ? email : undefined,
    saleDate: saleDate ? saleDate : undefined,
    saleEndDate: saleEndDate ? saleEndDate : undefined,
  };
}

/** Client-side validation mirroring the backend's required fields. */
export function validateListingForm(values: ListingFormValues): string | null {
  if (!values.businessName.trim()) return "Business name is required.";
  if (!values.shortDescription.trim())
    return "A short description is required.";
  if (!values.website.trim()) return "A website address is required.";
  if (!values.location.trim()) return "A Denver metro location is required.";
  if (
    values.category === Category.upcomingEstateSale &&
    !values.saleDate.trim()
  ) {
    return "Upcoming estate sales need a sale date.";
  }
  const saleEndDate = values.saleEndDate.trim();
  if (saleEndDate) {
    const start = parseSaleDate(values.saleDate);
    const end = parseSaleDate(saleEndDate);
    if (!end) return "Enter the sale end date as a valid calendar date.";
    if (start && end.getTime() < start.getTime()) {
      return "The sale end date must be on or after the sale start date.";
    }
  }
  return null;
}

/** Case-insensitive keyword match over business name and description. */
export function matchesKeyword(listing: ListingView, keyword: string): boolean {
  const needle = keyword.trim().toLowerCase();
  if (!needle) return true;
  return (
    listing.businessName.toLowerCase().includes(needle) ||
    listing.shortDescription.toLowerCase().includes(needle)
  );
}

export function filterListings(
  listings: ListingView[],
  category: "all" | Category,
  keyword: string,
): ListingView[] {
  return listings.filter(
    (listing) =>
      (category === "all" || listing.category === category) &&
      matchesKeyword(listing, keyword),
  );
}
