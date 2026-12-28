import { createActor } from "@/backend";
import type { BackupError } from "@/backend";
import { queryKeys } from "@/lib/queryClient";
import { useActor } from "@caffeineai/core-infrastructure";
import { useMutation, useQueryClient } from "@tanstack/react-query";

/** The format marker every valid backup document carries. */
export const BACKUP_FORMAT_MARKER = "denver-estate-directory-backup";

/** The backup schema version this client understands. */
export const BACKUP_FORMAT_VERSION = 1;

/** A single listing as it appears inside a backup document. */
export interface BackupListingPreview {
  id: bigint;
  businessName: string;
  category: string;
  location: string;
  createdAt: bigint;
}

/** The parts of a backup document the preview panel renders. */
export interface BackupPreview {
  takenAt: bigint;
  version: bigint;
  nextListingId: bigint;
  listings: BackupListingPreview[];
}

/** Human-readable message for a backend backup failure. */
export function describeBackupError(error: BackupError): string {
  switch (error.__kind__) {
    case "notAuthorized":
      return "Only the site owner can back up or restore the directory.";
    case "invalidFormat":
      return error.invalidFormat;
    case "invalidDocument":
      return error.invalidDocument;
    default:
      return "Something went wrong. Please try again.";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toBigInt(value: unknown): bigint | null {
  if (typeof value === "number" && Number.isInteger(value)) {
    return BigInt(value);
  }
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) {
    return BigInt(value.trim());
  }
  return null;
}

function toText(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/**
 * Read a backup document's preview fields without trusting its shape. Returns a
 * message describing the first problem instead of throwing, so the caller can
 * show it inline and leave the directory untouched.
 */
export function parseBackupPreview(
  text: string,
): { ok: true; preview: BackupPreview } | { ok: false; message: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return {
      ok: false,
      message: "That file is not readable as a backup document.",
    };
  }

  if (!isRecord(parsed)) {
    return {
      ok: false,
      message: "That file is not a Denver Estate Directory backup.",
    };
  }

  if (parsed.format !== BACKUP_FORMAT_MARKER) {
    return {
      ok: false,
      message: "That file is not a Denver Estate Directory backup.",
    };
  }

  const version = toBigInt(parsed.version);
  if (version === null) {
    return { ok: false, message: "The backup is missing its version." };
  }
  if (version !== BigInt(BACKUP_FORMAT_VERSION)) {
    return {
      ok: false,
      message: `This backup uses version ${version.toString()}, which this app cannot restore.`,
    };
  }

  const takenAt = toBigInt(parsed.takenAt);
  if (takenAt === null) {
    return { ok: false, message: "The backup is missing its taken-at time." };
  }

  const nextListingId = toBigInt(parsed.nextListingId);
  if (nextListingId === null) {
    return { ok: false, message: "The backup is missing its id counter." };
  }

  if (!Array.isArray(parsed.listings)) {
    return { ok: false, message: "The backup has no listings to restore." };
  }

  const listings: BackupListingPreview[] = [];
  for (const entry of parsed.listings) {
    if (!isRecord(entry)) {
      return {
        ok: false,
        message: "The backup contains an unreadable listing.",
      };
    }
    const id = toBigInt(entry.id);
    const businessName = toText(entry.businessName);
    const category = toText(entry.category);
    const location = toText(entry.location);
    const createdAt = toBigInt(entry.createdAt);
    if (
      id === null ||
      businessName === null ||
      category === null ||
      location === null ||
      createdAt === null
    ) {
      return {
        ok: false,
        message: "The backup contains an unreadable listing.",
      };
    }
    listings.push({ id, businessName, category, location, createdAt });
  }

  return {
    ok: true,
    preview: { takenAt, version, nextListingId, listings },
  };
}

/** Owner only: download the whole directory as a JSON backup document. */
export function useExportBackup() {
  const { actor } = useActor(createActor);
  return useMutation({
    mutationFn: async () => {
      if (!actor) throw new Error("Backend is not ready");
      return actor.exportBackup();
    },
  });
}

/**
 * Owner only: replace the entire directory with a backup document. On success
 * every listing-derived query is invalidated so the admin table and the public
 * directory both show the restored contents immediately.
 */
export function useImportBackup() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (document: string) => {
      if (!actor) throw new Error("Backend is not ready");
      return actor.importBackup(document);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.listings });
      void queryClient.invalidateQueries({ queryKey: queryKeys.listingRoot });
    },
  });
}
