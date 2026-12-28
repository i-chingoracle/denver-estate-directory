import { Category } from "@/backend";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CATEGORY_LABELS } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ListingFormValues } from "@/types/listing";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { useEffect, useId, useRef } from "react";

export interface AdminListingFormProps {
  values: ListingFormValues;
  onChange: (values: ListingFormValues) => void;
  onSubmit: () => void;
  onCancel: () => void;
  /** True while the create/update mutation is in flight. */
  isSaving: boolean;
  /** "create" for a new listing, "edit" when an existing one is loaded. */
  mode: "create" | "edit";
  /** Validation or backend error to surface above the fields. */
  error: string | null;
  /** Success confirmation shown after a mutation settles. */
  success: string | null;
}

const FIELD_CLASS =
  "h-10 rounded-md border-input bg-card text-sm shadow-none focus-visible:ring-2 focus-visible:ring-ring/40";

/**
 * The admin create/edit form. Owns no state of its own — the parent route
 * holds the draft so a failed save can restore it and the table can load a
 * listing into the same fields.
 */
export function AdminListingForm({
  values,
  onChange,
  onSubmit,
  onCancel,
  isSaving,
  mode,
  error,
  success,
}: AdminListingFormProps) {
  const fieldId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const isUpcoming = values.category === Category.upcomingEstateSale;

  /**
   * When the editor opens for an existing listing, move focus to the first
   * field and scroll the form into view so the admin lands on the editor they
   * just opened, even when it is anchored below the fold.
   */
  useEffect(() => {
    if (mode !== "edit") return;
    const form = formRef.current;
    if (!form) return;
    form.scrollIntoView({ block: "nearest" });
    const firstField = form.querySelector<HTMLElement>(
      "input, textarea, select, button",
    );
    firstField?.focus();
  }, [mode]);

  /** Escape dismisses an open editor, matching the Cancel controls. */
  useEffect(() => {
    if (mode !== "edit") return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [mode, onCancel]);

  const set = <K extends keyof ListingFormValues>(
    key: K,
    value: ListingFormValues[K],
  ) => {
    onChange({ ...values, [key]: value });
  };

  /**
   * Sale dates only apply to Upcoming Estate Sale listings. Clear them when
   * the category changes away so hidden values are never submitted.
   */
  const setCategory = (category: Category) => {
    if (category === Category.upcomingEstateSale) {
      onChange({ ...values, category });
      return;
    }
    onChange({ ...values, category, saleDate: "", saleEndDate: "" });
  };

  const id = (name: string) => `${fieldId}-${name}`;

  return (
    <form
      ref={formRef}
      data-ocid="admin.form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      className="rounded-lg border border-border bg-card p-6 shadow-lifted md:p-8"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-border pb-5">
        <div>
          <p className="label-eyebrow">
            {mode === "edit" ? "Editing listing" : "New listing"}
          </p>
          <h2 className="mt-1 font-display text-2xl font-semibold tracking-tight text-foreground">
            {mode === "edit" ? "Update this entry" : "Add to the ledger"}
          </h2>
        </div>
        {mode === "edit" ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onCancel}
            data-ocid="admin.form.cancel_button"
          >
            Cancel edit
          </Button>
        ) : null}
      </div>

      {error ? (
        <div
          data-ocid="admin.form.error_state"
          role="alert"
          className="mt-5 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive"
        >
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {success ? (
        <output
          data-ocid="admin.form.success_state"
          className="mt-5 flex items-start gap-2 rounded-md border border-success/30 bg-success/5 px-3 py-2.5 text-sm text-success"
        >
          <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{success}</span>
        </output>
      ) : null}

      <div className="mt-6 grid gap-5 md:grid-cols-2">
        <div className="flex flex-col gap-2 md:col-span-2">
          <Label htmlFor={id("businessName")}>
            Business name <span className="text-accent">*</span>
          </Label>
          <Input
            id={id("businessName")}
            data-ocid="admin.form.business_name_input"
            value={values.businessName}
            onChange={(event) => set("businessName", event.target.value)}
            placeholder="Mile High Estate Liquidators"
            autoComplete="organization"
            className={FIELD_CLASS}
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor={id("category")}>
            Category <span className="text-accent">*</span>
          </Label>
          <Select
            value={values.category}
            onValueChange={(value) => setCategory(value as Category)}
          >
            <SelectTrigger
              id={id("category")}
              data-ocid="admin.form.category_select"
              className={cn(FIELD_CLASS, "w-full")}
            >
              <SelectValue placeholder="Choose a category" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={Category.estateSaleCompany}>
                {CATEGORY_LABELS[Category.estateSaleCompany]}
              </SelectItem>
              <SelectItem value={Category.upcomingEstateSale}>
                {CATEGORY_LABELS[Category.upcomingEstateSale]}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor={id("location")}>
            Denver metro location <span className="text-accent">*</span>
          </Label>
          <Input
            id={id("location")}
            data-ocid="admin.form.location_input"
            value={values.location}
            onChange={(event) => set("location", event.target.value)}
            placeholder="Washington Park, Denver"
            className={FIELD_CLASS}
          />
        </div>

        <div className="flex flex-col gap-2 md:col-span-2">
          <Label htmlFor={id("shortDescription")}>
            Short description <span className="text-accent">*</span>
          </Label>
          <Textarea
            id={id("shortDescription")}
            data-ocid="admin.form.description_textarea"
            value={values.shortDescription}
            onChange={(event) => set("shortDescription", event.target.value)}
            placeholder="Full-service estate liquidation with appraisal, staging, and online bidding across the Denver metro."
            rows={3}
            className="min-h-20 rounded-md border-input bg-card text-sm shadow-none focus-visible:ring-2 focus-visible:ring-ring/40"
          />
        </div>

        <div className="flex flex-col gap-2 md:col-span-2">
          <Label htmlFor={id("website")}>
            Website address <span className="text-accent">*</span>
          </Label>
          <Input
            id={id("website")}
            data-ocid="admin.form.website_input"
            value={values.website}
            onChange={(event) => set("website", event.target.value)}
            placeholder="milehighestates.com"
            inputMode="url"
            autoComplete="url"
            className={FIELD_CLASS}
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor={id("phone")}>
            Phone{" "}
            <span className="font-normal text-muted-foreground">optional</span>
          </Label>
          <Input
            id={id("phone")}
            data-ocid="admin.form.phone_input"
            value={values.phone}
            onChange={(event) => set("phone", event.target.value)}
            placeholder="(303) 555-0142"
            inputMode="tel"
            autoComplete="tel"
            className={FIELD_CLASS}
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor={id("email")}>
            Email{" "}
            <span className="font-normal text-muted-foreground">optional</span>
          </Label>
          <Input
            id={id("email")}
            data-ocid="admin.form.email_input"
            value={values.email}
            onChange={(event) => set("email", event.target.value)}
            placeholder="hello@milehighestates.com"
            inputMode="email"
            autoComplete="email"
            className={FIELD_CLASS}
          />
        </div>

        {isUpcoming ? (
          <>
            <div className="flex flex-col gap-2">
              <Label htmlFor={id("saleDate")}>
                Sale start date <span className="text-accent">*</span>
              </Label>
              <Input
                id={id("saleDate")}
                data-ocid="admin.form.sale_date_input"
                type="date"
                value={values.saleDate}
                onChange={(event) => set("saleDate", event.target.value)}
                className={cn(FIELD_CLASS, "md:max-w-xs")}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor={id("saleEndDate")}>
                Sale end date{" "}
                <span className="font-normal text-muted-foreground">
                  optional
                </span>
              </Label>
              <Input
                id={id("saleEndDate")}
                data-ocid="admin.form.sale_end_date_input"
                type="date"
                value={values.saleEndDate}
                min={values.saleDate || undefined}
                onChange={(event) => set("saleEndDate", event.target.value)}
                className={cn(FIELD_CLASS, "md:max-w-xs")}
              />
            </div>

            <p className="text-xs text-muted-foreground md:col-span-2">
              Leave the end date blank for a single-day sale. Past-dated sales
              stay listed and are marked as past.
            </p>
          </>
        ) : null}
      </div>

      <div className="mt-7 flex flex-wrap items-center gap-3 border-t border-border pt-5">
        <Button
          type="submit"
          disabled={isSaving}
          data-ocid="admin.form.submit_button"
        >
          {isSaving ? (
            <Loader2 aria-hidden="true" className="size-4 animate-spin" />
          ) : null}
          {isSaving
            ? "Saving…"
            : mode === "edit"
              ? "Save changes"
              : "Create listing"}
        </Button>
        {mode === "edit" ? (
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            data-ocid="admin.form.cancel_button"
          >
            Cancel
          </Button>
        ) : null}
        <p className="font-mono text-xs text-muted-foreground">
          Fields marked <span className="text-accent">*</span> are required
        </p>
      </div>
    </form>
  );
}
