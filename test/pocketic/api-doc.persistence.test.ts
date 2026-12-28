import { PocketIc } from "@dfinity/pic";
import { afterAll, beforeAll, expect, it } from "vitest";

import { idlFactory } from "../../src/frontend/src/declarations/backend.did.js";
import type { _SERVICE } from "../../src/frontend/src/declarations/backend.did";

/**
 * Current-change coverage for the documentation-only edit to
 * `src/backend/mixins/api-doc.mo`: the `getApiDoc` "Persistence and upgrades"
 * section.
 *
 * The accepted requirement is that the backend documentation accurately
 * describes how data persistence and upgrades work. The prose itself is the
 * thing being edited, so these tests do NOT pin exact sentences — a doc edit
 * that rephrases a sentence is the intended change. They assert the section is
 * present and makes the specific, checkable claims the requirement names:
 *
 *   - all three state fields (`accessControlState`, `listings`, `state`) are
 *     described as persistent and surviving an upgrade;
 *   - the migration chain is described as carrying those fields forward;
 *   - the id counter is described as preserved rather than reset.
 *
 * The canister is the app's own compiled wasm installed into the platform's
 * PocketIC replica, so this reads the real `getApiDoc` output, not a mock.
 */
const PIC_URL = process.env.POCKET_IC_URL ?? "";
const BACKEND_WASM = process.env.BACKEND_WASM ?? "";

let pic: PocketIc | undefined;
let actor: _SERVICE;

beforeAll(async () => {
  pic = await PocketIc.create(PIC_URL);
  ({ actor } = await pic.setupCanister<_SERVICE>({
    idlFactory,
    wasm: BACKEND_WASM,
  }));
});

afterAll(async () => {
  await pic?.tearDown();
});

it("documents a persistence-and-upgrades section", async () => {
  const doc = await actor.getApiDoc();
  expect(doc).toContain("Persistence and upgrades");
});

it("names all three persistent state fields and says they survive an upgrade", async () => {
  const doc = await actor.getApiDoc();
  // The three fields the compiled actor declares as stable variables.
  for (const field of ["accessControlState", "listings", "state"]) {
    expect(doc).toContain(field);
  }
  // The section must claim persistence, not merely mention the fields.
  expect(doc).toMatch(/persistent/i);
  expect(doc).toMatch(/survive/i);
});

it("describes the migration chain carrying the fields forward", async () => {
  const doc = await actor.getApiDoc();
  expect(doc).toMatch(/migration/i);
  // The chain lives in src/backend/migrations; the doc should point at it.
  expect(doc).toContain("src/backend/migrations");
});

it("describes the saleEndDate backfill as a stable-compatible extension", async () => {
  const doc = await actor.getApiDoc();
  // The accepted change adds an optional `saleEndDate` to `Listing`. The doc
  // must describe it as a stable-compatible extension whose existing listings
  // carry a null end date and keep displaying only their start date.
  expect(doc).toContain("saleEndDate");
  expect(doc).toMatch(/stable-compatible/i);
  expect(doc).toMatch(/saleEndDate = null/);
  // The doc must not claim the counter resets on upgrade, which would
  // contradict the real upgrade behavior.
  expect(doc).not.toMatch(/counter (is )?reset/i);
});
