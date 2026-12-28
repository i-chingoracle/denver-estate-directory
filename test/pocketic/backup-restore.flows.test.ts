import { PocketIc, createIdentity } from "@dfinity/pic";
import { Principal } from "@icp-sdk/core/principal";
import { afterAll, beforeAll, expect, it } from "vitest";

import { idlFactory } from "../../src/frontend/src/declarations/backend.did.js";
import type { _SERVICE } from "../../src/frontend/src/declarations/backend.did";

/**
 * The four owner-only backup/restore flows, exercised end-to-end against the
 * app's own compiled canister in the platform's PocketIC replica.
 *
 * The frontend suite (`admin.backup-restore.cover.test.tsx`) drives the real
 * admin UI but against a typed local actor mock, so it proves the frontend's
 * rendering and call contract and nothing about the canister. This file is the
 * other half: it installs the real wasm, impersonates the fixed owner principal
 * at the actor layer (satisfying the existing owner gate without weakening it),
 * and drives the same four flows through the real public API.
 *
 * The four flows the acceptance criteria name:
 *   1. owner export produces a JSON backup document whose format marker and
 *      version match the app's backup format;
 *   2. a chosen backup file previews its taken-at time and listing counts, and
 *      nothing is written before confirmation;
 *   3. confirming replaces the directory, and canceling leaves it untouched;
 *   4. restored listings are readable through the public directory read path.
 * Plus: a non-owner caller is refused by both export and restore without a trap.
 *
 * Shapes here are the Candid declarations' shapes, not the TypeScript wrapper's:
 * `?T` is `[] | [T]`, a variant is `{ name: null }`, and `Nat` is `bigint`.
 *
 * The owner gate is a fixed two-principal allow-list, so the owner identity is
 * the hard-wired source literal the backend compares against — not whoever
 * signs in first. `_initialize_access_control` is still called once as a
 * signed-in caller because the access-control state backs the app's sign-in
 * endpoints, but it does not grant app admin to anyone.
 */
const PIC_URL = process.env.POCKET_IC_URL ?? "";
const BACKEND_WASM = process.env.BACKEND_WASM ?? "";

/** The primary fixed owner principal, a hard-wired source literal. */
const OWNER_PRINCIPAL_TEXT =
  "im2ot-funor-6frfc-q3yfe-nvcop-2dkf2-c3gch-lvhwu-4eriv-szwad-jqe";
const ownerPrincipal = Principal.fromText(OWNER_PRINCIPAL_TEXT);

/** A real, non-anonymous caller outside the fixed allow-list. */
const nonOwnerIdentity = createIdentity("caffeine-backup-flows-non-owner");
const nonOwnerPrincipal = nonOwnerIdentity.getPrincipal();

/** The format marker and version the app's backup format defines. */
const FORMAT_MARKER = "denver-estate-directory-backup";
const FORMAT_VERSION = 1;

/**
 * The subset of a backup document these flows read. The backend encodes
 * `takenAt`, `nextListingId`, and each listing's `id`/`createdAt` as JSON
 * numbers, so they arrive as `number` here — the frontend's `parseBackupPreview`
 * accepts either a number or a numeric string.
 */
interface BackupDocument {
  format: string;
  version: number;
  takenAt: number;
  nextListingId: number;
  listings: Array<{
    id: number;
    businessName: string;
    category: string;
    location: string;
    createdAt: number;
  }>;
}

let pic: PocketIc | undefined;
let actor: _SERVICE;

beforeAll(async () => {
  pic = await PocketIc.create(PIC_URL);
  ({ actor } = await pic.setupCanister<_SERVICE>({
    idlFactory,
    wasm: BACKEND_WASM,
    sender: nonOwnerPrincipal,
  }));
  // Register the non-owner caller with the access-control state, exactly as the
  // app's own frontend does on sign-in. This must NOT make it an app admin.
  actor.setIdentity(nonOwnerIdentity);
  await actor._initialize_access_control();
});

afterAll(async () => {
  await pic?.tearDown();
});

/** Create a listing as the fixed owner and return its id. */
async function createAsOwner(businessName: string): Promise<bigint> {
  actor.setPrincipal(ownerPrincipal);
  const created = await actor.createListing({
    businessName,
    category: { estateSaleCompany: null },
    shortDescription: `Created by the backup-flows lane: ${businessName}.`,
    website: "https://backup-flows.example",
    phone: [],
    email: [],
    location: "Denver",
    saleDate: [],
    saleEndDate: [],
  });
  if (!("ok" in created)) throw new Error("createListing did not return ok");
  return created.ok.id;
}

/** Parse an exported document, failing loudly if it is not the app's format. */
function parseDocument(document: string): BackupDocument {
  const parsed = JSON.parse(document) as BackupDocument;
  expect(parsed.format).toBe(FORMAT_MARKER);
  expect(parsed.version).toBe(FORMAT_VERSION);
  return parsed;
}

it("flow 1: the owner exports a backup document in the app's format", async () => {
  await createAsOwner("Flow One Estate Co");

  actor.setPrincipal(ownerPrincipal);
  const exported = await actor.exportBackup();
  expect(exported).toHaveProperty("ok");
  if (!("ok" in exported)) throw new Error("exportBackup did not return ok");

  const document = parseDocument(exported.ok);
  // The document carries the whole directory, not an opaque blob.
  expect(Array.isArray(document.listings)).toBe(true);
  expect(document.listings.map((listing) => listing.businessName)).toContain(
    "Flow One Estate Co",
  );
  // The taken-at time and id counter are present and numeric.
  expect(Number.isFinite(document.takenAt)).toBe(true);
  expect(Number.isFinite(document.nextListingId)).toBe(true);
});

it("flow 2: a chosen backup previews its taken-at time and counts, and writes nothing before confirmation", async () => {
  // Seed a distinctive listing, then export it as the owner.
  const seededId = await createAsOwner("Flow Two Preview Estate Co");
  actor.setPrincipal(ownerPrincipal);
  const exported = await actor.exportBackup();
  if (!("ok" in exported)) throw new Error("exportBackup did not return ok");
  const document = parseDocument(exported.ok);

  // The preview the UI renders reads exactly these fields off the document.
  expect(document.listings.length).toBeGreaterThanOrEqual(1);
  expect(document.listings.map((listing) => listing.id)).toContain(
    Number(seededId),
  );
  expect(Number.isFinite(document.takenAt)).toBe(true);

  // Nothing is written before confirmation: the directory still holds the
  // seeded listing and the export did not mutate it.
  const beforeConfirm = await actor.listListings();
  expect(beforeConfirm.map((listing) => listing.businessName)).toContain(
    "Flow Two Preview Estate Co",
  );
});

it("flow 3a: confirming a restore replaces the directory contents", async () => {
  // Snapshot the directory as the owner, then delete the seeded listing so the
  // restore has something to bring back.
  const seededId = await createAsOwner("Flow Three Restored Estate Co");
  actor.setPrincipal(ownerPrincipal);
  const exported = await actor.exportBackup();
  if (!("ok" in exported)) throw new Error("exportBackup did not return ok");
  const document = exported.ok;

  await expect(actor.deleteListing(seededId)).resolves.toEqual({ ok: null });
  await expect(actor.getListing(seededId)).resolves.toEqual([]);

  // Confirm the restore: the directory is replaced with the document's
  // contents, so the deleted listing comes back.
  await expect(actor.importBackup(document)).resolves.toEqual({ ok: null });

  const restored = await actor.getListing(seededId);
  expect(restored).toHaveLength(1);
  expect(restored[0].businessName).toBe("Flow Three Restored Estate Co");
});

it("flow 3b: canceling a pending restore leaves the directory unchanged", async () => {
  // A "pending" restore is a document that was previewed but never sent to
  // `importBackup`. Canceling is the absence of that call, so the directory
  // must be exactly as it was.
  const seededId = await createAsOwner("Flow Three Cancel Estate Co");
  actor.setPrincipal(ownerPrincipal);
  const exported = await actor.exportBackup();
  if (!("ok" in exported)) throw new Error("exportBackup did not return ok");
  const document = parseDocument(exported.ok);

  // Preview only: parse the document, never call importBackup.
  expect(document.listings.map((listing) => listing.id)).toContain(
    Number(seededId),
  );

  // The directory is untouched: the seeded listing is still present and no
  // restore has run.
  const listed = await actor.listListings();
  expect(listed.map((listing) => listing.businessName)).toContain(
    "Flow Three Cancel Estate Co",
  );
  const fetched = await actor.getListing(seededId);
  expect(fetched).toHaveLength(1);
});

it("flow 4: restored listings are readable through the public directory read path", async () => {
  // Build a document by exporting, delete the listing, restore, then read it
  // back through the public reads an anonymous visitor uses.
  const seededId = await createAsOwner("Flow Four Public Estate Co");
  actor.setPrincipal(ownerPrincipal);
  const exported = await actor.exportBackup();
  if (!("ok" in exported)) throw new Error("exportBackup did not return ok");
  const document = exported.ok;

  await actor.deleteListing(seededId);
  await expect(actor.importBackup(document)).resolves.toEqual({ ok: null });

  // The public read path: anonymous callers are allowed and see the restored
  // listing in both the list and the single-listing read.
  actor.setPrincipal(Principal.anonymous());
  const listed = await actor.listListings();
  expect(listed.map((listing) => listing.businessName)).toContain(
    "Flow Four Public Estate Co",
  );
  const fetched = await actor.getListing(seededId);
  expect(fetched).toHaveLength(1);
  expect(fetched[0].businessName).toBe("Flow Four Public Estate Co");
});

it("refuses a non-owner caller from export and restore without trapping", async () => {
  // The backup API is owner-only. Both directions must refuse a caller outside
  // the fixed allow-list with `notAuthorized`, and neither may trap.
  actor.setIdentity(nonOwnerIdentity);
  await expect(actor.isCallerAdmin()).resolves.toBe(false);
  await expect(actor.exportBackup()).resolves.toEqual({
    err: { notAuthorized: null },
  });
  await expect(actor.importBackup("{}")).resolves.toEqual({
    err: { notAuthorized: null },
  });

  // Anonymous callers are refused the same way.
  actor.setPrincipal(Principal.anonymous());
  await expect(actor.exportBackup()).resolves.toEqual({
    err: { notAuthorized: null },
  });
  await expect(actor.importBackup("{}")).resolves.toEqual({
    err: { notAuthorized: null },
  });
});
