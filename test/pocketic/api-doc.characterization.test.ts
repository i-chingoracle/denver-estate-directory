import { PocketIc, createIdentity } from "@dfinity/pic";
import { Principal } from "@icp-sdk/core/principal";
import { afterAll, beforeAll, expect, it } from "vitest";

import { idlFactory } from "../../src/frontend/src/declarations/backend.did.js";
import type { _SERVICE } from "../../src/frontend/src/declarations/backend.did";

/**
 * Characterization of the behavior a documentation-only edit to the backend
 * `getApiDoc` Markdown must preserve.
 *
 * The accepted change rewrites the Markdown returned by `getApiDoc`. The prose
 * itself is the thing being edited, so these tests deliberately do NOT pin the
 * exact wording — a doc edit that rephrases a sentence is the intended change,
 * not a regression. They protect the observable contract around the doc that a
 * careless edit can still break:
 *
 *   - `getApiDoc` stays callable and returns a substantive Markdown document
 *     rather than an empty string or a trap (a broken Motoko string literal
 *     compiles into a doc that is empty or truncated);
 *   - the document still names the public API surface it is supposed to
 *     describe, so an edit cannot silently gut the reference;
 *   - the id counter the doc describes keeps advancing monotonically through
 *     the real canister, which is the observable half of the persistence
 *     requirement the doc documents.
 *
 * The canister is the app's own compiled wasm installed into the platform's
 * PocketIC replica, so this exercises the real `getApiDoc` and the real id
 * counter, not a mock.
 */
const PIC_URL = process.env.POCKET_IC_URL ?? "";
const BACKEND_WASM = process.env.BACKEND_WASM ?? "";

const PRIMARY_ADMIN_PRINCIPAL_TEXT =
  "im2ot-funor-6frfc-q3yfe-nvcop-2dkf2-c3gch-lvhwu-4eriv-szwad-jqe";
const primaryAdminPrincipal = Principal.fromText(PRIMARY_ADMIN_PRINCIPAL_TEXT);

const adminIdentity = createIdentity("caffeine-api-doc-characterization-admin");

let pic: PocketIc | undefined;
let actor: _SERVICE;

beforeAll(async () => {
  pic = await PocketIc.create(PIC_URL);
  ({ actor } = await pic.setupCanister<_SERVICE>({
    idlFactory,
    wasm: BACKEND_WASM,
    sender: primaryAdminPrincipal,
  }));
  actor.setIdentity(adminIdentity);
  actor.setPrincipal(primaryAdminPrincipal);
});

afterAll(async () => {
  await pic?.tearDown();
});

it("returns a substantive Markdown document instead of an empty or truncated one", async () => {
  const doc = await actor.getApiDoc();
  expect(typeof doc).toBe("string");
  // A broken string literal yields an empty or near-empty doc; the real one is
  // a multi-section reference. The bound is deliberately loose so a doc edit
  // that trims prose still passes.
  expect(doc.trim().length).toBeGreaterThan(200);
  expect(doc).toContain("#");
});

it("still names the public API surface it documents", async () => {
  const doc = await actor.getApiDoc();
  // Every public method the doc is meant to describe must still appear. This
  // is a presence check, not a prose check: the edit may reword the sentences
  // around these names.
  for (const method of [
    "listListings",
    "getListing",
    "createListing",
    "updateListing",
    "deleteListing",
    "isCallerAdmin",
    "getAdminPrincipal",
  ]) {
    expect(doc).toContain(method);
  }
});

it("keeps the listing-id counter advancing monotonically through the real canister", async () => {
  // The doc states ids are assigned by the backend starting at 0 and that the
  // counter is persistent. The observable half of that claim is that each
  // successful create allocates a fresh, strictly increasing id — the property
  // a persistence change would break by resetting the counter.
  const before = await actor.listListings();
  const maxBefore = before.reduce(
    (max, listing) => (listing.id > max ? listing.id : max),
    -1n,
  );

  const created = await actor.createListing({
    businessName: "Api Doc Characterization Co",
    category: { estateSaleCompany: null },
    shortDescription: "Created to observe the id counter.",
    website: "https://apidoc.example",
    phone: [],
    email: [],
    location: "Denver",
    saleDate: [],
    saleEndDate: [],
  });
  if (!("ok" in created)) throw new Error("createListing did not return ok");
  expect(created.ok.id).toBeGreaterThan(maxBefore);

  const second = await actor.createListing({
    businessName: "Api Doc Characterization Co Two",
    category: { estateSaleCompany: null },
    shortDescription: "Created to observe the id counter again.",
    website: "https://apidoc.example",
    phone: [],
    email: [],
    location: "Denver",
    saleDate: [],
    saleEndDate: [],
  });
  if (!("ok" in second)) throw new Error("createListing did not return ok");
  expect(second.ok.id).toBeGreaterThan(created.ok.id);

  // Clean up so the shared canister's directory is left as it was found.
  await actor.deleteListing(created.ok.id);
  await actor.deleteListing(second.ok.id);
});
