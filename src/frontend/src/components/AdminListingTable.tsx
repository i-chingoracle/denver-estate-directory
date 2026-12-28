import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ListingDisplay } from "@/types/listing";
import { Check, Loader2, Pencil, Trash2, X } from "lucide-react";
import type { ReactNode } from "react";
import { Fragment } from "react";

export interface AdminListingTableProps {
  listings: ListingDisplay[];
  /** Id of the listing currently loaded into the form, if any. */
  editingId: bigint | null;
  /** Id of the listing awaiting delete confirmation, if any. */
  confirmingId: bigint | null;
  /** Id of the listing whose delete mutation is in flight, if any. */
  deletingId: bigint | null;
  onEdit: (listing: ListingDisplay) => void;
  onRequestDelete: (listing: ListingDisplay) => void;
  onConfirmDelete: (listing: ListingDisplay) => void;
  onCancelDelete: () => void;
  /**
   * The editor rendered directly beneath the row being edited, so it always
   * appears exactly where the admin clicked. Null when nothing is being edited.
   */
  editor: ReactNode;
}

function CategoryBadge({ listing }: { listing: ListingDisplay }) {
  return (
    <Badge
      variant="outline"
      className="rounded-full border-transparent bg-secondary px-2.5 py-1 font-mono text-[0.625rem] font-medium uppercase tracking-[0.14em] text-secondary-foreground"
    >
      {listing.categoryLabel}
    </Badge>
  );
}

/**
 * The admin's ledger view: every listing as a row with its monospaced meta
 * rail and inline edit / delete controls. Delete asks for confirmation in
 * place rather than in a modal so the row stays in context.
 */
export function AdminListingTable({
  listings,
  editingId,
  confirmingId,
  deletingId,
  onEdit,
  onRequestDelete,
  onConfirmDelete,
  onCancelDelete,
  editor,
}: AdminListingTableProps) {
  return (
    <div
      data-ocid="admin.listings_table"
      className="overflow-hidden rounded-lg border border-border bg-card shadow-subtle"
    >
      <div className="hidden grid-cols-[minmax(0,2.4fr)_minmax(0,1.6fr)_minmax(0,1fr)_auto] items-center gap-4 border-b border-border bg-muted/50 px-5 py-3 md:grid">
        <span className="label-eyebrow">Listing</span>
        <span className="label-eyebrow">Location</span>
        <span className="label-eyebrow">Sale date</span>
        <span className="label-eyebrow text-right">Actions</span>
      </div>

      <ul className="divide-y divide-border">
        {listings.map((listing, index) => {
          const isEditing = editingId === listing.id;
          const isConfirming = confirmingId === listing.id;
          const isDeleting = deletingId === listing.id;
          const isUpcoming = listing.category === "upcomingEstateSale";
          const saleDateRangeLabel = isUpcoming
            ? listing.saleDateRangeLabel
            : null;
          const saleDateTime =
            isUpcoming && listing.saleEndDateInput
              ? `${listing.saleDateInput}/${listing.saleEndDateInput}`
              : listing.saleDateInput;

          return (
            <Fragment key={listing.id.toString()}>
              <li
                data-ocid={`admin.listings_table.row.${index + 1}`}
                className={cn(
                  "grid grid-cols-1 gap-4 px-5 py-5 transition-smooth md:grid-cols-[minmax(0,2.4fr)_minmax(0,1.6fr)_minmax(0,1fr)_auto] md:items-center",
                  isEditing && "bg-secondary/60",
                )}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <CategoryBadge listing={listing} />
                    {listing.isPast ? (
                      <Badge
                        variant="outline"
                        className="rounded-full border-transparent bg-accent px-2.5 py-1 font-mono text-[0.625rem] font-medium uppercase tracking-[0.14em] text-accent-foreground"
                      >
                        Past
                      </Badge>
                    ) : null}
                  </div>
                  <p className="mt-2 truncate font-display text-lg font-semibold tracking-tight text-foreground">
                    {listing.businessName}
                  </p>
                  <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                    {listing.shortDescription}
                  </p>
                </div>

                <div className="min-w-0 font-mono text-xs text-muted-foreground">
                  <p className="truncate">{listing.location}</p>
                  <p className="mt-1 truncate">{listing.website}</p>
                </div>

                <div className="font-mono text-xs">
                  {saleDateRangeLabel ? (
                    <time
                      dateTime={saleDateTime}
                      className={cn(
                        listing.isPast
                          ? "text-muted-foreground"
                          : "text-accent",
                      )}
                    >
                      {saleDateRangeLabel}
                    </time>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 md:justify-end">
                  {isConfirming ? (
                    <>
                      <span className="font-mono text-xs text-muted-foreground">
                        Delete?
                      </span>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={isDeleting}
                        onClick={() => onConfirmDelete(listing)}
                        data-ocid={`admin.listings_table.confirm_delete_button.${index + 1}`}
                      >
                        {isDeleting ? (
                          <Loader2
                            aria-hidden="true"
                            className="size-3.5 animate-spin"
                          />
                        ) : (
                          <Check aria-hidden="true" className="size-3.5" />
                        )}
                        Confirm
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={isDeleting}
                        onClick={onCancelDelete}
                        data-ocid={`admin.listings_table.cancel_delete_button.${index + 1}`}
                      >
                        <X aria-hidden="true" className="size-3.5" />
                        Cancel
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => onEdit(listing)}
                        data-ocid={`admin.listings_table.edit_button.${index + 1}`}
                      >
                        <Pencil aria-hidden="true" className="size-3.5" />
                        {isEditing ? "Editing" : "Edit"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => onRequestDelete(listing)}
                        data-ocid={`admin.listings_table.delete_button.${index + 1}`}
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 aria-hidden="true" className="size-3.5" />
                        Delete
                      </Button>
                    </>
                  )}
                </div>
              </li>

              {isEditing ? (
                <li
                  data-ocid={`admin.listings_table.editor_row.${index + 1}`}
                  className="bg-secondary/30 px-5 py-6"
                >
                  {editor}
                </li>
              ) : null}
            </Fragment>
          );
        })}
      </ul>
    </div>
  );
}
