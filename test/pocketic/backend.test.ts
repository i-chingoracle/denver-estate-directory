import { PocketIc, createIdentity } from "@dfinity/pic";
import { Principal } from "@icp-sdk/core/principal";
import { afterAll, beforeAll, expect, it } from "vitest";

import { idlFactory } from "../../src/frontend/src/declarations/backend.did.js";
import type { _SERVICE } from "../../src/frontend/src/declarations/backend.did";

/**
 * The backend lane: installs the app's own compiled wasm into the platform's
 * PocketIC replica and calls the real public API. The frontend suite mocks the
 * actor, so this is the only place the canister's own behavior is exercised.
 *
 * Shapes here are the Candid declarations' shapes, not the TypeScript wrapper's:
 * `?T` is `[] | [T]`, a variant is `{ name: null }`, and `Nat` is `bigint`.
 *
 * Admin access is hard-wired to two fixed principals, so the admin identities
 * are the literals the backend compares against — not whoever signs in first.
 * `_initialize_access_control` is still called once as a signed-in caller
 * because the access-control state backs the app's sign-in endpoints, but it
 * no longer grants admin to anyone.
 */
const PIC_URL = process.env.POCKET_IC_URL ?? "";
const BACKEND_WASM = process.env.BACKEND_WASM ?? "";

/**
 * The two principals the backend treats as admin, permanently. The primary is
 * the one `getAdminPrincipal()` reports; the secondary is recognized alongside
 * it. Both are hard-wired source literals.
 */
const PRIMARY_ADMIN_PRINCIPAL_TEXT =
  "im2ot-funor-6frfc-q3yfe-nvcop-2dkf2-c3gch-lvhwu-4eriv-szwad-jqe";
const SECONDARY_ADMIN_PRINCIPAL_TEXT =
  "x4dnw-x7vaq-x2pj2-e5psk-uesjz-zpjto-4sxfc-3amcp-3zfw3-pcs3n-tae";
const primaryAdminPrincipal = Principal.fromText(PRIMARY_ADMIN_PRINCIPAL_TEXT);
const secondaryAdminPrincipal = Principal.fromText(
  SECONDARY_ADMIN_PRINCIPAL_TEXT,
);

/**
 * A real, non-anonymous principal that is not the fixed admin. It is created
 * deterministically so the same caller is used across tests.
 */
const nonAdminIdentity = createIdentity("caffeine-backend-lane-non-admin");
const nonAdminPrincipal = nonAdminIdentity.getPrincipal();

let pic: PocketIc | undefined;
let actor: _SERVICE;

beforeAll(async () => {
  pic = await PocketIc.create(PIC_URL);
  ({ actor } = await pic.setupCanister<_SERVICE>({
    idlFactory,
    wasm: BACKEND_WASM,
    sender: nonAdminPrincipal,
  }));
  // Register the non-admin caller with the access-control state, exactly as the
  // app's own frontend does on sign-in. This must NOT make it admin.
  actor.setIdentity(nonAdminIdentity);
  await actor._initialize_access_control();
});

afterAll(async () => {
  await pic?.tearDown();
});

it("seeds sample listings so the directory is populated on first start", async () => {
  const listings = await actor.listListings();
  expect(listings.length).toBeGreaterThanOrEqual(5);
  expect(listings.map((l) => l.businessName)).toContain(
    "Mile High Estate Sales",
  );
  // Every seeded listing carries the fields the public cards render.
  for (const listing of listings) {
    expect(listing.businessName.length).toBeGreaterThan(0);
    expect(listing.shortDescription.length).toBeGreaterThan(0);
    expect(listing.location.length).toBeGreaterThan(0);
  }
});

it("seeds upcoming sales with multi-day date ranges", async () => {
  // The accepted requirement is that the seeded Upcoming Estate Sale listings
  // carry a real start/end range, not just a start date. A seed that dropped
  // the end date would still pass the count/name assertions above, so this
  // pins the range shape against the real canister.
  const listings = await actor.listListings();
  const upcoming = listings.filter(
    (listing) => "upcomingEstateSale" in listing.category,
  );
  expect(upcoming.length).toBeGreaterThanOrEqual(3);

  for (const listing of upcoming) {
    expect(listing.saleDate).toHaveLength(1);
    expect(listing.saleEndDate).toHaveLength(1);
    const start = listing.saleDate[0];
    const end = listing.saleEndDate[0];
    // A multi-day range: the end date is strictly after the start date.
    expect(end > start).toBe(true);
  }
});

it("answers a single-listing read and an unknown-id read without trapping", async () => {
  // Seed one listing explicitly rather than depending on the sample seed, so
  // this read-path test is independent of whether seeding ran.
  actor.setPrincipal(primaryAdminPrincipal);
  const created = await actor.createListing({
    businessName: "Single Read Estate Co",
    category: { estateSaleCompany: null },
    shortDescription: "Created to exercise the single-listing read.",
    website: "https://singleread.example",
    phone: [],
    email: [],
    location: "Denver",
    saleDate: [],
    saleEndDate: [],
  });
  if (!("ok" in created)) throw new Error("createListing did not return ok");

  const fetched = await actor.getListing(created.ok.id);
  expect(fetched).toHaveLength(1);
  expect(fetched[0].businessName).toBe("Single Read Estate Co");

  // An unknown id is an empty option, not a trap.
  await expect(actor.getListing(999_999n)).resolves.toEqual([]);

  await actor.deleteListing(created.ok.id);
});

it("reports the primary admin principal and never promotes the first caller", async () => {
  // The public getter names the primary principal the backend itself treats as
  // admin. The owners have confirmed their Internet Identity derives the same
  // principal on the live address as on the preview address, so the fixed
  // allow-list holds exactly these two literals.
  const reported = await actor.getAdminPrincipal();
  expect(reported.isAnonymous()).toBe(false);
  expect(reported).toEqual(primaryAdminPrincipal);
  actor.setPrincipal(reported);
  await expect(actor.isCallerAdmin()).resolves.toBe(true);

  // The first caller to initialize access control is a signed-in non-admin and
  // must not have been promoted.
  actor.setIdentity(nonAdminIdentity);
  await expect(actor.isCallerAdmin()).resolves.toBe(false);
});

it("recognizes both fixed owner principals as admin", async () => {
  // Both hard-wired literals must be admin. This is the regression guard for
  // the two-principal allow-list: the primary and the secondary are each
  // admitted, and neither is a placeholder.
  actor.setPrincipal(primaryAdminPrincipal);
  await expect(actor.isCallerAdmin()).resolves.toBe(true);

  actor.setPrincipal(secondaryAdminPrincipal);
  await expect(actor.isCallerAdmin()).resolves.toBe(true);
});

it("does not recognize a principal outside the fixed allow-list as admin", async () => {
  // A real, non-anonymous principal that is neither fixed literal is rejected.
  actor.setPrincipal(nonAdminPrincipal);
  await expect(actor.isCallerAdmin()).resolves.toBe(false);
});

it("returns false from isCallerAdmin for anonymous and signed-in non-owner callers without trapping", async () => {
  actor.setPrincipal(Principal.anonymous());
  await expect(actor.isCallerAdmin()).resolves.toBe(false);

  actor.setIdentity(nonAdminIdentity);
  await expect(actor.isCallerAdmin()).resolves.toBe(false);
});

it("rejects anonymous callers from the admin mutations", async () => {
  actor.setPrincipal(Principal.anonymous());
  const result = await actor.createListing({
    businessName: "Anonymous Attempt",
    category: { estateSaleCompany: null },
    shortDescription: "Should not be created.",
    website: "https://example.com",
    phone: [],
    email: [],
    location: "Denver",
    saleDate: [],
    saleEndDate: [],
  });
  expect(result).toEqual({ err: { notAuthorized: null } });
});

it("rejects a registered signed-in non-owner from the admin mutations", async () => {
  actor.setIdentity(nonAdminIdentity);
  await expect(actor.isCallerAdmin()).resolves.toBe(false);

  const result = await actor.createListing({
    businessName: "Non-Owner Attempt",
    category: { estateSaleCompany: null },
    shortDescription: "Should not be created.",
    website: "https://example.com",
    phone: [],
    email: [],
    location: "Denver",
    saleDate: [],
    saleEndDate: [],
  });
  expect(result).toEqual({ err: { notAuthorized: null } });

  // The rejected write left no trace in the public directory.
  const listed = await actor.listListings();
  expect(listed.map((l) => l.businessName)).not.toContain("Non-Owner Attempt");
});

it("round-trips a listing through the real canister as the primary admin", async () => {
  actor.setPrincipal(primaryAdminPrincipal);
  await expect(actor.isCallerAdmin()).resolves.toBe(true);

  const created = await actor.createListing({
    businessName: "Lane Test Estate Co",
    category: { estateSaleCompany: null },
    shortDescription: "Created by the backend lane.",
    website: "https://lanetest.example",
    phone: ["303-555-0000"],
    email: [],
    location: "Baker, Denver",
    saleDate: [],
    saleEndDate: [],
  });
  expect(created).toHaveProperty("ok");
  if (!("ok" in created)) throw new Error("createListing did not return ok");
  const id = created.ok.id;

  const fetched = await actor.getListing(id);
  expect(fetched).toHaveLength(1);
  expect(fetched[0]).toMatchObject({
    businessName: "Lane Test Estate Co",
    location: "Baker, Denver",
    phone: ["303-555-0000"],
  });

  // Update through the real API and read the new value back.
  const updated = await actor.updateListing(id, {
    businessName: "Lane Test Estate Co (Renamed)",
    category: { estateSaleCompany: null },
    shortDescription: "Updated by the backend lane.",
    website: "https://lanetest.example",
    phone: [],
    email: [],
    location: "Baker, Denver",
    saleDate: [],
    saleEndDate: [],
  });
  expect(updated).toHaveProperty("ok");
  const afterUpdate = await actor.getListing(id);
  expect(afterUpdate[0].businessName).toBe("Lane Test Estate Co (Renamed)");

  // Delete and confirm it is gone.
  await expect(actor.deleteListing(id)).resolves.toEqual({ ok: null });
  await expect(actor.getListing(id)).resolves.toEqual([]);
});

it("rejects a non-admin from updateListing and deleteListing", async () => {
  // Seed a listing as the primary admin so the non-admin has something to target.
  actor.setPrincipal(primaryAdminPrincipal);
  const created = await actor.createListing({
    businessName: "Guarded Estate Co",
    category: { estateSaleCompany: null },
    shortDescription: "Only the fixed admin may change this.",
    website: "https://guarded.example",
    phone: [],
    email: [],
    location: "Denver",
    saleDate: [],
    saleEndDate: [],
  });
  if (!("ok" in created)) throw new Error("createListing did not return ok");
  const id = created.ok.id;

  actor.setIdentity(nonAdminIdentity);
  await expect(
    actor.updateListing(id, {
      businessName: "Hijacked",
      category: { estateSaleCompany: null },
      shortDescription: "Should not be applied.",
      website: "https://guarded.example",
      phone: [],
      email: [],
      location: "Denver",
      saleDate: [],
      saleEndDate: [],
    }),
  ).resolves.toEqual({ err: { notAuthorized: null } });
  await expect(actor.deleteListing(id)).resolves.toEqual({
    err: { notAuthorized: null },
  });

  // The listing is untouched and still present.
  actor.setPrincipal(primaryAdminPrincipal);
  const fetched = await actor.getListing(id);
  expect(fetched).toHaveLength(1);
  expect(fetched[0].businessName).toBe("Guarded Estate Co");
});

it("lets the secondary admin create, update, and delete through the real canister", async () => {
  // The second fixed literal is a full admin, not a read-only alias: it must be
  // able to perform every guarded mutation, not merely pass isCallerAdmin.
  actor.setPrincipal(secondaryAdminPrincipal);
  await expect(actor.isCallerAdmin()).resolves.toBe(true);

  const created = await actor.createListing({
    businessName: "Secondary Admin Estate Co",
    category: { estateSaleCompany: null },
    shortDescription: "Created by the secondary admin.",
    website: "https://secondary.example",
    phone: [],
    email: [],
    location: "Capitol Hill, Denver",
    saleDate: [],
    saleEndDate: [],
  });
  if (!("ok" in created)) throw new Error("createListing did not return ok");
  const id = created.ok.id;

  const updated = await actor.updateListing(id, {
    businessName: "Secondary Admin Estate Co (Renamed)",
    category: { estateSaleCompany: null },
    shortDescription: "Updated by the secondary admin.",
    website: "https://secondary.example",
    phone: [],
    email: [],
    location: "Capitol Hill, Denver",
    saleDate: [],
    saleEndDate: [],
  });
  expect(updated).toHaveProperty("ok");
  const afterUpdate = await actor.getListing(id);
  expect(afterUpdate[0].businessName).toBe(
    "Secondary Admin Estate Co (Renamed)",
  );

  await expect(actor.deleteListing(id)).resolves.toEqual({ ok: null });
  await expect(actor.getListing(id)).resolves.toEqual([]);
});

it("validates required fields and the upcoming-sale date", async () => {
  actor.setPrincipal(primaryAdminPrincipal);

  const blank = await actor.createListing({
    businessName: "   ",
    category: { estateSaleCompany: null },
    shortDescription: "x",
    website: "https://example.com",
    phone: [],
    email: [],
    location: "Denver",
    saleDate: [],
    saleEndDate: [],
  });
  expect(blank).toEqual({
    err: { invalidInput: "Business name is required." },
  });

  const missingDate = await actor.createListing({
    businessName: "No Date Sale",
    category: { upcomingEstateSale: null },
    shortDescription: "An upcoming sale with no date.",
    website: "https://example.com",
    phone: [],
    email: [],
    location: "Denver",
    saleDate: [],
    saleEndDate: [],
  });
  expect(missingDate).toEqual({
    err: {
      invalidInput: "A sale start date is required for an upcoming estate sale.",
    },
  });
});

it("round-trips an upcoming sale with a start and end date through the real canister", async () => {
  actor.setPrincipal(primaryAdminPrincipal);

  const created = await actor.createListing({
    businessName: "Ranged Estate Sale",
    category: { upcomingEstateSale: null },
    shortDescription: "A multi-day sale with an explicit end date.",
    website: "https://ranged.example",
    phone: [],
    email: [],
    location: "Denver",
    saleDate: ["2026-10-03"],
    saleEndDate: ["2026-10-05"],
  });
  if (!("ok" in created)) throw new Error("createListing did not return ok");
  const id = created.ok.id;
  expect(created.ok.saleDate).toEqual(["2026-10-03"]);
  expect(created.ok.saleEndDate).toEqual(["2026-10-05"]);

  // Both dates survive a read back through the public API.
  const fetched = await actor.getListing(id);
  expect(fetched).toHaveLength(1);
  expect(fetched[0].saleDate).toEqual(["2026-10-03"]);
  expect(fetched[0].saleEndDate).toEqual(["2026-10-05"]);

  await actor.deleteListing(id);
});

it("stores an upcoming sale with only a start date as an absent end date", async () => {
  actor.setPrincipal(primaryAdminPrincipal);

  const created = await actor.createListing({
    businessName: "Single Day Estate Sale",
    category: { upcomingEstateSale: null },
    shortDescription: "A one-day sale with no end date.",
    website: "https://singleday.example",
    phone: [],
    email: [],
    location: "Denver",
    saleDate: ["2026-10-03"],
    saleEndDate: [],
  });
  if (!("ok" in created)) throw new Error("createListing did not return ok");
  const id = created.ok.id;
  expect(created.ok.saleDate).toEqual(["2026-10-03"]);
  expect(created.ok.saleEndDate).toEqual([]);

  const fetched = await actor.getListing(id);
  expect(fetched[0].saleEndDate).toEqual([]);

  await actor.deleteListing(id);
});

it("rejects an end date earlier than the start date and accepts an equal one", async () => {
  actor.setPrincipal(primaryAdminPrincipal);

  const earlier = await actor.createListing({
    businessName: "Backwards Range Sale",
    category: { upcomingEstateSale: null },
    shortDescription: "The end date precedes the start date.",
    website: "https://backwards.example",
    phone: [],
    email: [],
    location: "Denver",
    saleDate: ["2026-10-05"],
    saleEndDate: ["2026-10-03"],
  });
  expect(earlier).toEqual({
    err: {
      invalidInput: "Sale end date must be on or after the sale start date.",
    },
  });

  // The rejected write left no trace in the public directory.
  const listed = await actor.listListings();
  expect(listed.map((l) => l.businessName)).not.toContain(
    "Backwards Range Sale",
  );

  // An end date equal to the start date is a valid single-day range.
  const sameDay = await actor.createListing({
    businessName: "Same Day Range Sale",
    category: { upcomingEstateSale: null },
    shortDescription: "The end date equals the start date.",
    website: "https://sameday.example",
    phone: [],
    email: [],
    location: "Denver",
    saleDate: ["2026-10-03"],
    saleEndDate: ["2026-10-03"],
  });
  if (!("ok" in sameDay)) throw new Error("createListing did not return ok");
  expect(sameDay.ok.saleEndDate).toEqual(["2026-10-03"]);
  await actor.deleteListing(sameDay.ok.id);
});

it("rejects a blank end date when one is provided", async () => {
  actor.setPrincipal(primaryAdminPrincipal);

  const blankEnd = await actor.createListing({
    businessName: "Blank End Sale",
    category: { upcomingEstateSale: null },
    shortDescription: "The end date is blank.",
    website: "https://blankend.example",
    phone: [],
    email: [],
    location: "Denver",
    saleDate: ["2026-10-03"],
    saleEndDate: ["   "],
  });
  expect(blankEnd).toEqual({
    err: { invalidInput: "Sale end date cannot be blank when provided." },
  });
});

it("ignores an end date on an estate sale company listing", async () => {
  actor.setPrincipal(primaryAdminPrincipal);

  // The backend's company branch does not validate dates, so a company listing
  // with a stray end date is accepted and stored as given.
  const created = await actor.createListing({
    businessName: "Company With Stray Date",
    category: { estateSaleCompany: null },
    shortDescription: "A company listing that carries a date.",
    website: "https://companystray.example",
    phone: [],
    email: [],
    location: "Denver",
    saleDate: [],
    saleEndDate: ["2026-10-05"],
  });
  if (!("ok" in created)) throw new Error("createListing did not return ok");
  expect(created.ok.saleEndDate).toEqual(["2026-10-05"]);
  await actor.deleteListing(created.ok.id);
});

it("marks a past-dated upcoming sale as past while keeping it listed", async () => {
  actor.setPrincipal(primaryAdminPrincipal);

  const created = await actor.createListing({
    businessName: "Past Dated Sale",
    category: { upcomingEstateSale: null },
    shortDescription: "A sale whose date has already passed.",
    website: "https://example.com",
    phone: [],
    email: [],
    location: "Denver",
    saleDate: ["2000-01-01"],
    saleEndDate: [],
  });
  if (!("ok" in created)) throw new Error("createListing did not return ok");
  expect(created.ok.isPast).toBe(true);

  const listed = await actor.listListings();
  expect(listed.map((l) => l.businessName)).toContain("Past Dated Sale");
});

it("rejects anonymous and signed-in non-owner callers from exportBackup and importBackup", async () => {
  // The backup API is owner-only. Both directions must refuse a caller outside
  // the fixed allow-list with `notAuthorized`, and neither may trap.
  actor.setPrincipal(Principal.anonymous());
  await expect(actor.exportBackup()).resolves.toEqual({
    err: { notAuthorized: null },
  });
  await expect(actor.importBackup("{}")).resolves.toEqual({
    err: { notAuthorized: null },
  });

  actor.setIdentity(nonAdminIdentity);
  await expect(actor.isCallerAdmin()).resolves.toBe(false);
  await expect(actor.exportBackup()).resolves.toEqual({
    err: { notAuthorized: null },
  });
  await expect(actor.importBackup("{}")).resolves.toEqual({
    err: { notAuthorized: null },
  });
});

it("exports a backup document the owner can read back, and rejects malformed documents", async () => {
  actor.setPrincipal(primaryAdminPrincipal);

  const exported = await actor.exportBackup();
  expect(exported).toHaveProperty("ok");
  if (!("ok" in exported)) throw new Error("exportBackup did not return ok");

  // The document is the app's own JSON format, not an opaque blob.
  const parsed = JSON.parse(exported.ok) as {
    format: string;
    version: number;
    listings: unknown[];
  };
  expect(parsed.format).toBe("denver-estate-directory-backup");
  expect(parsed.version).toBe(1);
  expect(Array.isArray(parsed.listings)).toBe(true);

  // A document that is not JSON at all is an invalidFormat rejection.
  const notJson = await actor.importBackup("this is not json");
  expect(notJson).toHaveProperty("err");
  if (!("err" in notJson)) throw new Error("importBackup did not return err");
  expect(notJson.err).toHaveProperty("invalidFormat");

  // Valid JSON that is not a backup document is rejected: an object with no
  // format marker is an invalidFormat rejection.
  const notBackup = await actor.importBackup(JSON.stringify({ hello: "world" }));
  expect(notBackup).toHaveProperty("err");
  if (!("err" in notBackup)) throw new Error("importBackup did not return err");
  expect(notBackup.err).toHaveProperty("invalidFormat");

  // A document that carries the marker but an unsupported version is an
  // invalidDocument rejection, distinct from a malformed document.
  const wrongVersion = await actor.importBackup(
    JSON.stringify({
      format: "denver-estate-directory-backup",
      version: 99,
      takenAt: 0,
      nextListingId: 1,
      accessControlState: { adminAssigned: false, userRoles: [] },
      listings: [],
    }),
  );
  expect(wrongVersion).toHaveProperty("err");
  if (!("err" in wrongVersion)) {
    throw new Error("importBackup did not return err");
  }
  expect(wrongVersion.err).toHaveProperty("invalidDocument");
});

it("round-trips the directory through exportBackup and importBackup as the owner", async () => {
  actor.setPrincipal(primaryAdminPrincipal);

  // Seed a listing with a distinctive name so the round-trip is observable.
  const created = await actor.createListing({
    businessName: "Backup Round Trip Estate Co",
    category: { estateSaleCompany: null },
    shortDescription: "Created to exercise the backup round trip.",
    website: "https://backuprt.example",
    phone: [],
    email: [],
    location: "Denver",
    saleDate: [],
    saleEndDate: [],
  });
  if (!("ok" in created)) throw new Error("createListing did not return ok");
  const id = created.ok.id;

  const exported = await actor.exportBackup();
  if (!("ok" in exported)) throw new Error("exportBackup did not return ok");
  const document = exported.ok;

  // Delete the listing, then restore the exported document. The listing must
  // come back, proving import replaces the directory with the document's
  // contents rather than merely validating it.
  await expect(actor.deleteListing(id)).resolves.toEqual({ ok: null });
  await expect(actor.getListing(id)).resolves.toEqual([]);

  await expect(actor.importBackup(document)).resolves.toEqual({ ok: null });

  const restored = await actor.getListing(id);
  expect(restored).toHaveLength(1);
  expect(restored[0].businessName).toBe("Backup Round Trip Estate Co");

  await actor.deleteListing(id);
});

it("documents the two-principal fixed allow-list in getApiDoc", async () => {
  const doc = await actor.getApiDoc();
  // The accepted change widened the owner set to two fixed principals, so the
  // doc must describe a two-principal allow-list rather than a single owner.
  expect(doc).toContain("hard-wired to two fixed owner principals");
  expect(doc).toContain("isCallerAdmin");
  expect(doc).toContain("never traps");
  // The doc must not still claim a single fixed owner.
  expect(doc).not.toContain("hard-wired to a single fixed owner principal");
});
