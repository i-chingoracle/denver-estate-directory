import { IDL } from "@icp-sdk/core/candid";
import { describe, expect, it } from "vitest";

import { idlFactory } from "../declarations/backend.did.js";

/**
 * Characterization of the read/query dispatch contract.
 *
 * The accepted requirement is that every read operation in the app is served by
 * a query call (free) rather than an update call. The frontend cannot decide
 * that: `createActor` builds its actor from `idlFactory`, and the Candid
 * annotation on each method is what makes the agent send a query instead of an
 * update. `backend.d.ts` does not encode query-vs-update at all, so the IDL is
 * the single source of truth for how a read is dispatched.
 *
 * These tests pin that contract at the binding seam, before any production edit:
 *
 *   - the three read paths the acceptance criteria name — browsing the
 *     directory (`listListings`), opening a listing detail (`getListing`), and
 *     checking admin access (`isCallerAdmin`) — are declared `query`;
 *   - every other read-only method the app exposes is declared `query` too, so
 *     a read cannot silently become a paid update call;
 *   - the mutating methods stay update calls, because a `query` annotation on a
 *     method that writes would be rejected by the replica rather than silently
 *     accepted.
 *
 * This reads the generated declarations the app actually ships, not a mock. It
 * proves the dispatch contract, not that a particular deployment served it.
 */
const service = idlFactory({ IDL });

/** The Candid annotations on a method, e.g. `["query"]` or `[]` for an update. */
function annotationsFor(method: string): string[] {
  const field = service._fields.find(([name]) => name === method);
  if (field === undefined) {
    throw new Error(`method ${method} is missing from the Candid service`);
  }
  const type = field[1];
  // `IDL.Func` is the factory; `IDL.FuncClass` is the instance type it builds.
  if (!(type instanceof IDL.FuncClass)) {
    throw new Error(`method ${method} is not a Candid function`);
  }
  return type.annotations;
}

/**
 * The three read paths the acceptance criteria name, plus the remaining
 * read-only methods the app exposes. All of them must be queries.
 */
const READ_METHODS = [
  // Browsing the directory.
  "listListings",
  // Opening a listing detail.
  "getListing",
  // Checking admin access.
  "isCallerAdmin",
  // The remaining read-only surface.
  "getAdminPrincipal",
  "getCallerUserRole",
  "getApiDoc",
  "schema",
  "execute",
] as const;

/**
 * The mutating methods. They must stay update calls: a query cannot write, so a
 * `query` annotation here would be a correctness bug, not a cost optimization.
 */
const UPDATE_METHODS = [
  "createListing",
  "updateListing",
  "deleteListing",
  "_initialize_access_control",
  "_internet_identity_sign_in_start",
  "_internet_identity_sign_in_finish",
  "assignCallerUserRole",
  // The owner-only backup API. Both directions are guarded writes: `exportBackup`
  // reads the whole directory but is owner-gated and returns a document the
  // caller must be authorized to receive, and `importBackup` replaces the
  // directory. Neither is a public read, so neither is a query.
  "exportBackup",
  "importBackup",
] as const;

describe("Candid read/query dispatch contract", () => {
  it.each(READ_METHODS)("declares %s as a query call", (method) => {
    expect(annotationsFor(method)).toContain("query");
  });

  it.each(UPDATE_METHODS)("keeps %s an update call", (method) => {
    expect(annotationsFor(method)).not.toContain("query");
  });

  it("declares every read-only method the app exposes as a query", () => {
    // A guard against a new read method being added without the annotation: the
    // list above is the app's read surface, and each entry is asserted above.
    // This test fails loudly if the service grows a method the list omits.
    const declared = service._fields.map(([name]) => name);
    const known = new Set<string>([...READ_METHODS, ...UPDATE_METHODS]);
    const unclassified = declared.filter((name) => !known.has(name));
    expect(unclassified).toEqual([]);
  });
});
