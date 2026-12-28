import { AccessDenied } from "@/components/AccessDenied";
import { AdminBackupRestore } from "@/components/AdminBackupRestore";
import { AdminListingForm } from "@/components/AdminListingForm";
import { AdminListingTable } from "@/components/AdminListingTable";
import { ListingGridSkeleton } from "@/components/ListingGridSkeleton";
import { useAuth } from "@/hooks/useAuth";
import {
  useCreateListing,
  useDeleteListing,
  useIsCallerAdmin,
  useListings,
  useUpdateListing,
} from "@/hooks/useListings";
import {
  emptyListingForm,
  formToInput,
  listingToForm,
  toListingDisplay,
  validateListingForm,
} from "@/lib/format";
import { applyRouteHead } from "@/lib/head";
import { adminHead } from "@/lib/seo";
import { Route as rootRoute } from "@/routes/__root";
import type { ListingDisplay, ListingFormValues } from "@/types/listing";
import { createRoute } from "@tanstack/react-router";
import { AlertCircle, CheckCircle2, Copy, Loader2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

/**
 * Admin route shell. The page body is owned by the admin page task; this file
 * owns the route registration and the access gate. Anonymous visitors and
 * signed-in non-owners both see the shared AccessDenied surface, so the admin
 * tools never mount for anyone but the site owner.
 */
export const Route = createRoute({
  getParentRoute: () => rootRoute,
  path: "/admin",
  component: AdminGate,
});

function AdminGate() {
  const { isAuthenticated, isInitializing } = useAuth();
  const { data: isAdmin, isPending: isCheckingAdmin } = useIsCallerAdmin();

  useEffect(() => {
    applyRouteHead(adminHead());
  }, []);

  if (isInitializing || (isAuthenticated && isCheckingAdmin)) {
    return (
      <section
        data-ocid="admin.loading_state"
        className="mx-auto flex w-full max-w-2xl flex-col items-center gap-4 px-4 py-24 text-center md:px-8"
      >
        <p className="label-eyebrow">Admin</p>
        <p className="text-base text-muted-foreground">Checking your access…</p>
      </section>
    );
  }

  if (!isAuthenticated || !isAdmin) {
    return <AccessDenied />;
  }

  return <AdminPage />;
}

function AdminPage() {
  const { principalId } = useAuth();
  const { data: listings, isPending, isError, error } = useListings();
  const createListing = useCreateListing();
  const updateListing = useUpdateListing();
  const deleteListing = useDeleteListing();

  const [form, setForm] = useState<ListingFormValues>(() => emptyListingForm());
  const [editingId, setEditingId] = useState<bigint | null>(null);
  const [confirmingId, setConfirmingId] = useState<bigint | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const rows = useMemo<ListingDisplay[]>(
    () => (listings ?? []).map(toListingDisplay),
    [listings],
  );

  const isSaving = createListing.isPending || updateListing.isPending;
  const deletingId = deleteListing.isPending
    ? (deleteListing.variables ?? null)
    : null;

  const resetForm = () => {
    setForm(emptyListingForm());
    setEditingId(null);
    setFormError(null);
  };

  const handleSubmit = () => {
    const validationError = validateListingForm(form);
    if (validationError) {
      setFormSuccess(null);
      setFormError(validationError);
      return;
    }

    const input = formToInput(form);
    const wasEditing = editingId !== null;
    const targetId = editingId;

    setFormError(null);
    setFormSuccess(null);

    if (wasEditing && targetId !== null) {
      updateListing.mutate(
        { id: targetId, input },
        {
          onSuccess: (result) => {
            if (result.__kind__ === "err") {
              setFormError(describeListingError(result.err));
              return;
            }
            setFormSuccess(`Saved changes to ${input.businessName}.`);
            resetForm();
          },
          onError: (mutationError) => {
            setFormError(mutationError.message);
          },
        },
      );
      return;
    }

    createListing.mutate(input, {
      onSuccess: (result) => {
        if (result.__kind__ === "err") {
          setFormError(describeListingError(result.err));
          return;
        }
        setFormSuccess(`Added ${input.businessName} to the directory.`);
        resetForm();
      },
      onError: (mutationError) => {
        setFormError(mutationError.message);
      },
    });
  };

  const handleEdit = (listing: ListingDisplay) => {
    setForm(listingToForm(listing));
    setEditingId(listing.id);
    setConfirmingId(null);
    setFormError(null);
    setFormSuccess(null);
  };

  const handleConfirmDelete = (listing: ListingDisplay) => {
    deleteListing.mutate(listing.id, {
      onSuccess: (result) => {
        setConfirmingId(null);
        if (result.__kind__ === "err") {
          setFormError(describeListingError(result.err));
          return;
        }
        if (editingId === listing.id) {
          resetForm();
        }
        setFormSuccess(`Removed ${listing.businessName} from the directory.`);
      },
      onError: (mutationError) => {
        setConfirmingId(null);
        setFormError(mutationError.message);
      },
    });
  };

  const handleCopyPrincipal = async () => {
    if (!principalId) return;
    try {
      await navigator.clipboard.writeText(principalId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section
      data-ocid="admin.page"
      className="mx-auto w-full max-w-6xl px-4 py-12 md:px-8 md:py-16"
    >
      <header className="flex flex-wrap items-end justify-between gap-6 border-b border-border pb-8">
        <div>
          <p className="label-eyebrow">Admin</p>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-foreground md:text-4xl">
            Manage listings
          </h1>
          <p className="mt-3 max-w-xl text-base text-muted-foreground">
            Add estate sale companies and upcoming sales to the public
            directory, then keep their details current.
          </p>
        </div>

        <div
          data-ocid="admin.principal_panel"
          className="w-full rounded-lg border border-border bg-card p-4 shadow-subtle sm:w-auto sm:min-w-[20rem]"
        >
          <p className="label-eyebrow">Signed in as owner</p>
          <div className="mt-2 flex items-center gap-2">
            <code
              data-ocid="admin.principal_id"
              className="min-w-0 flex-1 break-all font-mono text-xs leading-relaxed text-foreground"
            >
              {principalId ?? "—"}
            </code>
            <button
              type="button"
              onClick={handleCopyPrincipal}
              disabled={!principalId}
              aria-label="Copy principal ID"
              data-ocid="admin.copy_principal_button"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-input text-muted-foreground transition-smooth hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              {copied ? (
                <CheckCircle2 aria-hidden="true" className="size-4" />
              ) : (
                <Copy aria-hidden="true" className="size-4" />
              )}
            </button>
          </div>
          <p className="mt-2 font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground">
            {copied ? "Copied to clipboard" : "Internet Identity principal"}
          </p>
        </div>
      </header>

      <div className="mt-10">
        {editingId === null ? (
          <AdminListingForm
            values={form}
            onChange={setForm}
            onSubmit={handleSubmit}
            onCancel={resetForm}
            isSaving={isSaving}
            mode="create"
            error={formError}
            success={formSuccess}
          />
        ) : null}
      </div>

      <div className="mt-14">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="label-eyebrow">Directory</p>
            <h2 className="mt-1 font-display text-2xl font-semibold tracking-tight text-foreground">
              All listings
            </h2>
          </div>
          {!isPending && !isError ? (
            <p className="font-mono text-xs text-muted-foreground">
              {rows.length} {rows.length === 1 ? "entry" : "entries"}
            </p>
          ) : null}
        </div>

        <div className="mt-6">
          {isPending ? (
            <ListingGridSkeleton />
          ) : isError ? (
            <div
              data-ocid="admin.listings_table.error_state"
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
            >
              <AlertCircle
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0"
              />
              <span>
                {error instanceof Error
                  ? error.message
                  : "Could not load listings."}
              </span>
            </div>
          ) : rows.length === 0 ? (
            <div
              data-ocid="admin.listings_table.empty_state"
              className="rounded-lg border border-dashed border-border bg-card px-6 py-14 text-center"
            >
              <p className="font-display text-xl font-semibold tracking-tight text-foreground">
                No listings yet
              </p>
              <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
                Use the form above to add the first estate sale company or
                upcoming sale to the Denver metro directory.
              </p>
            </div>
          ) : (
            <AdminListingTable
              listings={rows}
              editingId={editingId}
              confirmingId={confirmingId}
              deletingId={deletingId}
              onEdit={handleEdit}
              onRequestDelete={(listing) => setConfirmingId(listing.id)}
              onConfirmDelete={handleConfirmDelete}
              onCancelDelete={() => setConfirmingId(null)}
              editor={
                <AdminListingForm
                  values={form}
                  onChange={setForm}
                  onSubmit={handleSubmit}
                  onCancel={resetForm}
                  isSaving={isSaving}
                  mode="edit"
                  error={formError}
                  success={formSuccess}
                />
              }
            />
          )}
        </div>

        {deleteListing.isPending ? (
          <p
            data-ocid="admin.delete_pending_state"
            className="mt-4 flex items-center gap-2 font-mono text-xs text-muted-foreground"
          >
            <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
            Removing listing…
          </p>
        ) : null}
      </div>

      <AdminBackupRestore currentListingCount={rows.length} />
    </section>
  );
}

function describeListingError(error: {
  __kind__: "notAuthorized" | "invalidInput" | "notFound";
  invalidInput?: string;
}): string {
  switch (error.__kind__) {
    case "notAuthorized":
      return "Your identity is not authorized to change listings.";
    case "invalidInput":
      return error.invalidInput ?? "The listing details are not valid.";
    case "notFound":
      return "That listing no longer exists. Refresh the list and try again.";
    default:
      return "Something went wrong. Please try again.";
  }
}
