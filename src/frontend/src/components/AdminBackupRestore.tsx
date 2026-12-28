import { Button } from "@/components/ui/button";
import {
  BACKUP_FORMAT_MARKER,
  type BackupPreview,
  describeBackupError,
  parseBackupPreview,
  useExportBackup,
  useImportBackup,
} from "@/hooks/useBackupRestore";
import { timestampToDate } from "@/lib/format";
import {
  AlertCircle,
  CheckCircle2,
  DatabaseBackup,
  Download,
  Loader2,
  RotateCcw,
  Upload,
  X,
} from "lucide-react";
import { useRef, useState } from "react";

export interface AdminBackupRestoreProps {
  /** How many listings the directory currently holds. */
  currentListingCount: number;
}

const BACKUP_TIMESTAMP_FORMATTER = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
});

/** Render a backup's taken-at time, or a fallback when it is unreadable. */
function formatTakenAt(takenAt: bigint): string {
  const date = timestampToDate(takenAt);
  return date ? BACKUP_TIMESTAMP_FORMATTER.format(date) : "an unknown time";
}

/** Build the download filename, e.g. `denver-estate-directory-backup-2026-09-21-1432.json`. */
function backupFilename(takenAt: bigint): string {
  const date = timestampToDate(takenAt) ?? new Date();
  const pad = (value: number) => value.toString().padStart(2, "0");
  const stamp = [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    "-",
    pad(date.getHours()),
    pad(date.getMinutes()),
  ].join("");
  return `denver-estate-directory-backup-${stamp}.json`;
}

function triggerDownload(filename: string, contents: string) {
  const blob = new Blob([contents], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/**
 * Owner-only Backup & restore panel. Export downloads a single JSON document
 * holding the whole directory; restore reads a chosen file, validates it, shows
 * a preview of what would change, and only writes after an explicit confirm.
 */
export function AdminBackupRestore({
  currentListingCount,
}: AdminBackupRestoreProps) {
  const exportBackup = useExportBackup();
  const importBackup = useImportBackup();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [pending, setPending] = useState<{
    filename: string;
    document: string;
    preview: BackupPreview;
  } | null>(null);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [restoreMessage, setRestoreMessage] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const handleExport = () => {
    setExportMessage(null);
    setExportError(null);
    exportBackup.mutate(undefined, {
      onSuccess: (result) => {
        if (result.__kind__ === "err") {
          setExportError(describeBackupError(result.err));
          return;
        }
        const preview = parseBackupPreview(result.ok);
        const takenAt = preview.ok ? preview.preview.takenAt : 0n;
        const count = preview.ok ? preview.preview.listings.length : 0;
        triggerDownload(backupFilename(takenAt), result.ok);
        setExportMessage(
          `Backup downloaded with ${count} ${
            count === 1 ? "listing" : "listings"
          }.`,
        );
      },
      onError: (error) => {
        setExportError(error.message);
      },
    });
  };

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    // Allow re-selecting the same file after a cancel or a failed read.
    event.target.value = "";
    if (!file) return;

    setRestoreMessage(null);
    setRestoreError(null);
    setPending(null);

    let text: string;
    try {
      text = await file.text();
    } catch {
      setRestoreError("That file could not be read from your device.");
      return;
    }

    const parsed = parseBackupPreview(text);
    if (!parsed.ok) {
      setRestoreError(parsed.message);
      return;
    }

    setPending({
      filename: file.name,
      document: text,
      preview: parsed.preview,
    });
  };

  const handleConfirmRestore = () => {
    if (!pending) return;
    setRestoreMessage(null);
    setRestoreError(null);
    importBackup.mutate(pending.document, {
      onSuccess: (result) => {
        if (result.__kind__ === "err") {
          setRestoreError(describeBackupError(result.err));
          return;
        }
        const count = pending.preview.listings.length;
        setPending(null);
        setRestoreMessage(
          `Directory restored from ${pending.filename} — ${count} ${
            count === 1 ? "listing" : "listings"
          } now live.`,
        );
      },
      onError: (error) => {
        setRestoreError(error.message);
      },
    });
  };

  const handleCancelRestore = () => {
    setPending(null);
    setRestoreError(null);
  };

  const isExporting = exportBackup.isPending;
  const isRestoring = importBackup.isPending;

  return (
    <section
      data-ocid="admin.backup_restore.section"
      aria-labelledby="admin-backup-heading"
      className="mt-14"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <p className="label-eyebrow">Owner tools</p>
          <h2
            id="admin-backup-heading"
            className="mt-1 font-display text-2xl font-semibold tracking-tight text-foreground"
          >
            Backup &amp; restore
          </h2>
        </div>
        <p className="font-mono text-xs text-muted-foreground">
          {currentListingCount}{" "}
          {currentListingCount === 1 ? "listing" : "listings"} in the directory
        </p>
      </div>

      <p className="mt-3 max-w-2xl text-sm text-muted-foreground">
        Download the entire directory as a single JSON file, or put a previous
        backup back. Restoring replaces every listing and the id counter, so
        shared listing links keep working.
      </p>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <article
          data-ocid="admin.backup_restore.export_card"
          className="flex flex-col rounded-lg border border-border bg-card p-6 shadow-subtle"
        >
          <div className="flex items-center gap-2 text-primary">
            <DatabaseBackup aria-hidden="true" className="size-4" />
            <p className="label-eyebrow text-primary">Backup</p>
          </div>
          <h3 className="mt-3 font-display text-lg font-semibold tracking-tight text-foreground">
            Export the directory
          </h3>
          <p className="mt-2 flex-1 text-sm text-muted-foreground">
            One file with every listing, its id and creation time, the
            next-listing-id counter, and the access-control state.
          </p>

          <div className="mt-5">
            <Button
              type="button"
              onClick={handleExport}
              disabled={isExporting}
              data-ocid="admin.backup_restore.export_button"
              className="w-full sm:w-auto"
            >
              {isExporting ? (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <Download aria-hidden="true" className="size-4" />
              )}
              {isExporting ? "Preparing backup…" : "Download backup"}
            </Button>
          </div>

          {isExporting ? (
            <p
              data-ocid="admin.backup_restore.export_loading_state"
              className="mt-3 flex items-center gap-2 font-mono text-xs text-muted-foreground"
            >
              <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
              Reading every listing…
            </p>
          ) : null}

          {exportMessage ? (
            <output
              data-ocid="admin.backup_restore.export_success_state"
              className="mt-3 flex items-start gap-2 rounded-md border border-success/30 bg-success/5 px-3 py-2 text-sm text-success"
            >
              <CheckCircle2
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0"
              />
              <span>{exportMessage}</span>
            </output>
          ) : null}

          {exportError ? (
            <p
              data-ocid="admin.backup_restore.export_error_state"
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
            >
              <AlertCircle
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0"
              />
              <span>{exportError}</span>
            </p>
          ) : null}
        </article>

        <article
          data-ocid="admin.backup_restore.restore_card"
          className="flex flex-col rounded-lg border border-border bg-card p-6 shadow-subtle"
        >
          <div className="flex items-center gap-2 text-accent">
            <RotateCcw aria-hidden="true" className="size-4" />
            <p className="label-eyebrow text-accent">Restore</p>
          </div>
          <h3 className="mt-3 font-display text-lg font-semibold tracking-tight text-foreground">
            Restore from a backup
          </h3>
          <p className="mt-2 flex-1 text-sm text-muted-foreground">
            Choose a backup file from your device. Nothing is written until you
            review the preview and confirm.
          </p>

          <div className="mt-5">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              disabled={isRestoring}
              data-ocid="admin.backup_restore.file_input"
              className="sr-only"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
              disabled={isRestoring}
              data-ocid="admin.backup_restore.upload_button"
              className="w-full sm:w-auto"
            >
              <Upload aria-hidden="true" className="size-4" />
              Choose backup file
            </Button>
          </div>

          {restoreError ? (
            <p
              data-ocid="admin.backup_restore.restore_error_state"
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
            >
              <AlertCircle
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0"
              />
              <span>{restoreError}</span>
            </p>
          ) : null}

          {restoreMessage ? (
            <output
              data-ocid="admin.backup_restore.restore_success_state"
              className="mt-3 flex items-start gap-2 rounded-md border border-success/30 bg-success/5 px-3 py-2 text-sm text-success"
            >
              <CheckCircle2
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0"
              />
              <span>{restoreMessage}</span>
            </output>
          ) : null}
        </article>
      </div>

      {pending ? (
        <div
          data-ocid="admin.backup_restore.preview_panel"
          className="mt-6 rounded-lg border border-accent/40 bg-accent/5 p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="label-eyebrow text-accent">Confirm restore</p>
              <h3 className="mt-1 font-display text-lg font-semibold tracking-tight text-foreground">
                Review before replacing the directory
              </h3>
            </div>
            <button
              type="button"
              onClick={handleCancelRestore}
              disabled={isRestoring}
              aria-label="Cancel restore"
              data-ocid="admin.backup_restore.cancel_button"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-input text-muted-foreground transition-smooth hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          </div>

          <dl className="mt-5 grid gap-4 sm:grid-cols-3">
            <div>
              <dt className="label-eyebrow">Taken at</dt>
              <dd
                data-ocid="admin.backup_restore.preview_taken_at"
                className="mt-1 font-mono text-sm text-foreground"
              >
                {formatTakenAt(pending.preview.takenAt)}
              </dd>
            </div>
            <div>
              <dt className="label-eyebrow">Listings in backup</dt>
              <dd
                data-ocid="admin.backup_restore.preview_backup_count"
                className="mt-1 font-mono text-sm text-foreground"
              >
                {pending.preview.listings.length}
              </dd>
            </div>
            <div>
              <dt className="label-eyebrow">Listings now</dt>
              <dd
                data-ocid="admin.backup_restore.preview_current_count"
                className="mt-1 font-mono text-sm text-foreground"
              >
                {currentListingCount}
              </dd>
            </div>
          </dl>

          <p
            data-ocid="admin.backup_restore.preview_summary"
            className="mt-4 text-sm text-muted-foreground"
          >
            {pending.preview.listings.length} in backup, {currentListingCount}{" "}
            now. Restoring replaces the entire directory with {pending.filename}{" "}
            and restores the id counter.
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="destructive"
              onClick={handleConfirmRestore}
              disabled={isRestoring}
              data-ocid="admin.backup_restore.confirm_button"
            >
              {isRestoring ? (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <RotateCcw aria-hidden="true" className="size-4" />
              )}
              {isRestoring ? "Restoring…" : "Replace directory"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={handleCancelRestore}
              disabled={isRestoring}
              data-ocid="admin.backup_restore.cancel_restore_button"
            >
              Cancel
            </Button>
          </div>

          {isRestoring ? (
            <p
              data-ocid="admin.backup_restore.restore_loading_state"
              className="mt-3 flex items-center gap-2 font-mono text-xs text-muted-foreground"
            >
              <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
              Replacing the directory…
            </p>
          ) : null}
        </div>
      ) : null}

      <p className="mt-4 font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground">
        Format {BACKUP_FORMAT_MARKER}
      </p>
    </section>
  );
}
