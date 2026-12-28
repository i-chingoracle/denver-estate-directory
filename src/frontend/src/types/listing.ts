import type { Category, ListingInput, ListingView } from "@/backend";

export type { Category, ListingInput, ListingView };
export { Category as CategoryValue } from "@/backend";

/** The three filter states offered on the public directory. */
export type CategoryFilter = "all" | Category;

/** A listing paired with the derived display fields the UI renders. */
export interface ListingDisplay extends ListingView {
  categoryLabel: string;
  /** Human-readable sale date, e.g. "Sun, May 15". Null when no date is set. */
  saleDateLabel: string | null;
  /** ISO `yyyy-mm-dd` value for `<input type="date">`, or "" when unset. */
  saleDateInput: string;
  /**
   * Human-readable sale date range, e.g. "Sat, Oct 3 – Mon, Oct 5". Falls back
   * to the start date alone when no end date is set. Null when no date is set.
   */
  saleDateRangeLabel: string | null;
  /** ISO `yyyy-mm-dd` end date for `<input type="date">`, or "" when unset. */
  saleEndDateInput: string;
}

/** The editable shape of the admin listing form. */
export interface ListingFormValues {
  businessName: string;
  category: Category;
  shortDescription: string;
  website: string;
  phone: string;
  email: string;
  location: string;
  saleDate: string;
  saleEndDate: string;
}

export type { ListingError, ListingId } from "@/backend";
