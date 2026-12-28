import { PocketIc, createIdentity } from "@dfinity/pic";
import { Principal } from "@icp-sdk/core/principal";
import { afterAll, beforeAll, expect, it } from "vitest";

import { idlFactory as previousIdlFactory } from "../../.old/src/frontend/src/declarations/backend.did.js";
import type { _SERVICE as _PREVIOUS_SERVICE } from "../../.old/src/frontend/src/declarations/backend.did";
import { idlFactory } from "../../src/frontend/src/declarations/backend.did.js";
import type { _SERVICE } from "../../src/frontend/src/declarations/backend.did";

/**
 * The persistence/upgrade contract the `getApiDoc` "Persistence and upgrades"
 * section documents, exercised against the real canister.
 *
 * The accepted requirement is that all important user data — listings, the
 * admin/access-control state, and the listing-id counter — survives a canister
 * upgrade. The documentation-only change to `api-doc.mo` claims exactly that,
 * so this test installs the previous revision, writes data through its public
 * API, upgrades to the wasm this build produces, and reads the data back
 * through the new API.
 *
 * This is the only test in the build that can see a wrong migration: a
 * migration that resets the fields would deploy green and silently destroy the
 * directory. `mops check --fix` compares stable *signatures*, which is a
 * type-level check, not a data-survival one.
 *
 * The runner only runs `*upgrade*` files when a previous revision exists to
 * upgrade from, and supplies its wasm as `BACKEND_WASM_PREVIOUS`. Shapes here
 * are the Candid declarations' shapes: `?T` is `[] | [T]`, a variant is
 * `{ name: null }`, and `Nat` is `bigint`.
 */
const PIC_URL = process.env.POCKET_IC_URL ?? "";
const BACKEND_WASM = process.env.BACKEND_WASM ?? "";
const PREVIOUS_WASM = process.env.BACKEND_WASM_PREVIOUS ?? "";

const PRIMARY_ADMIN_PRINCIPAL_TEXT =
  "im2ot-funor-6frfc-q3yfe-nvcop-2dkf2-c3gch-lvhwu-4eriv-szwad-jqe";
const primaryAdminPrincipal = Principal.fromText(PRIMARY_ADMIN_PRINCIPAL_TEXT);

/**
 * A real, non-anonymous caller that is not a fixed admin. It is registered
 * through the previous revision's access-control endpoint so the upgrade has
 * access-control state to carry forward.
 */
const registeredIdentity = createIdentity("caffeine-persistence-upgrade-caller");

let pic: PocketIc | undefined;

beforeAll(async () => {
  pic = await PocketIc.create(PIC_URL);
});

afterAll(async () => {
  await pic?.tearDown();
});

it("carries listings, access-control state, and the id counter through a real upgrade", async () => {
  if (pic === undefined) throw new Error("PocketIC instance was not created");

  // 1. Install the revision the user is actually running. The fixed admin is
  //    made the canister controller so the upgrade below is authorized.
  const previous = await pic.setupCanister<_PREVIOUS_SERVICE>({
    idlFactory: previousIdlFactory,
    wasm: PREVIOUS_WASM,
    sender: primaryAdminPrincipal,
    controllers: [primaryAdminPrincipal],
  });

  // 2. Write data through the OLD public API, as the deployed app did.
  //    Register a non-admin caller so the access-control state is non-empty.
  //    The access-control package assigns the first registered caller the
  //    `#admin` role in its own state; that role does NOT grant app admin,
  //    which is hard-wired to the fixed principal allow-list. The point here
  //    is that the registration itself is non-empty and must survive.
  previous.actor.setIdentity(registeredIdentity);
  await previous.actor._initialize_access_control();
  await expect(previous.actor.getCallerUserRole()).resolves.toEqual({
    admin: null,
  });
  await expect(previous.actor.isCallerAdmin()).resolves.toBe(false);

  //    Create a listing as the fixed admin. Its id is the counter's value at
  //    the moment of creation, so it pins both the listing and the counter.
  previous.actor.setPrincipal(primaryAdminPrincipal);
  const created = await previous.actor.createListing({
    businessName: "Pre-Upgrade Estate Co",
    category: { estateSaleCompany: null },
    shortDescription: "Written before the upgrade and must survive it.",
    website: "https://preupgrade.example",
    phone: ["303-555-0100"],
    email: [],
    location: "Five Points, Denver",
    saleDate: [],
    saleEndDate: [],
  });
  if (!("ok" in created)) throw new Error("createListing did not return ok");
  const preUpgradeId = created.ok.id;

  // 3. Upgrade to the version this build produces. The migration chain runs
  //    here when the stable signature changed; when it did not, Motoko carries
  //    the stable variables forward. Either way the data must survive.
  //    `wasm_memory_persistence: keep` is REQUIRED: these canisters are built
  //    with enhanced orthogonal persistence, and an upgrade without it is
  //    rejected with "Missing upgrade option".
  await pic.upgradeCanister({
    canisterId: previous.canisterId,
    wasm: BACKEND_WASM,
    sender: primaryAdminPrincipal,
    upgradeModeOptions: {
      skip_pre_upgrade: [],
      wasm_memory_persistence: [{ keep: null }],
    },
  });

  // 4. Read through the NEW API and assert both survival and the new shape.
  const upgraded = pic.createActor<_SERVICE>(idlFactory, previous.canisterId);

  // The listing written before the upgrade is still there, with its exact id
  // and fields. A migration that reinitialized `listings` would fail here.
  const fetched = await upgraded.getListing(preUpgradeId);
  expect(fetched).toHaveLength(1);
  expect(fetched[0]).toMatchObject({
    id: preUpgradeId,
    businessName: "Pre-Upgrade Estate Co",
    location: "Five Points, Denver",
    phone: ["303-555-0100"],
  });
  // The new shape: the migration backfills `saleEndDate = null` for a listing
  // written before the field existed. A migration that dropped the field, or
  // left it undefined, would fail here rather than only in front of a user.
  expect(fetched[0].saleEndDate).toEqual([]);
  expect(fetched[0].saleDate).toEqual([]);

  // The access-control state survived: the caller registered before the
  // upgrade is still registered with the same role, and still not an app
  // admin. A migration that reinitialized `accessControlState` would make
  // `getCallerUserRole` trap with `User is not registered` here.
  upgraded.setIdentity(registeredIdentity);
  await expect(upgraded.getCallerUserRole()).resolves.toEqual({ admin: null });
  await expect(upgraded.isCallerAdmin()).resolves.toBe(false);

  // The id counter survived: a create after the upgrade allocates a strictly
  // higher id than the pre-upgrade listing. A migration that reset
  // `state.nextListingId` to 0 would reuse the old id and fail here.
  upgraded.setPrincipal(primaryAdminPrincipal);
  const afterUpgrade = await upgraded.createListing({
    businessName: "Post-Upgrade Estate Co",
    category: { estateSaleCompany: null },
    shortDescription: "Written after the upgrade.",
    website: "https://postupgrade.example",
    phone: [],
    email: [],
    location: "Denver",
    saleDate: [],
    saleEndDate: [],
  });
  if (!("ok" in afterUpgrade)) {
    throw new Error("createListing did not return ok");
  }
  expect(afterUpgrade.ok.id).toBeGreaterThan(preUpgradeId);

  // Both listings are visible together, so the upgrade appended rather than
  // replaced the directory.
  const all = await upgraded.listListings();
  const names = all.map((listing) => listing.businessName);
  expect(names).toContain("Pre-Upgrade Estate Co");
  expect(names).toContain("Post-Upgrade Estate Co");
});
