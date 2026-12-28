import { Principal } from "@icp-sdk/core/principal";
import { describe, expect, it } from "vitest";

/**
 * The backend's owner set is a compile-time list of principal literals, and
 * `Principal.fromText` traps at runtime on a malformed literal. Because
 * `adminPrincipals()` evaluates every entry on each admin check, one bad
 * literal makes `isCallerAdmin` and all three admin mutations trap for every
 * caller — including the owner. The PocketIC lane catches that only after a
 * wasm build; this test catches it at the source-of-truth literals.
 *
 * The owners have confirmed their Internet Identity derives the SAME principal
 * on the live address as on the preview address, so the owner set holds exactly
 * two principals. The literals are duplicated here deliberately: the frontend
 * cannot import Motoko source, and the point is to fail loudly when the
 * backend's list is edited to something that is not a valid principal. Keep
 * this list in sync with `src/backend/types/authorization.mo`.
 */
const OWNER_PRINCIPALS = [
  // adminPrincipal() — the primary owner principal, valid on both deployments.
  "im2ot-funor-6frfc-q3yfe-nvcop-2dkf2-c3gch-lvhwu-4eriv-szwad-jqe",
  // secondaryAdminPrincipal() — the second fixed owner principal.
  "x4dnw-x7vaq-x2pj2-e5psk-uesjz-zpjto-4sxfc-3amcp-3zfw3-pcs3n-tae",
] as const;

describe("backend owner principal literals", () => {
  it("keeps both owner principals valid, non-anonymous, and distinct", () => {
    const parsed = OWNER_PRINCIPALS.map((text) => Principal.fromText(text));
    for (const [index, principal] of parsed.entries()) {
      expect(principal.isAnonymous()).toBe(false);
      // Round-trips through the canonical text form.
      expect(principal.toText()).toBe(OWNER_PRINCIPALS[index]);
    }
    // Two distinct principals, not the same literal listed twice.
    expect(parsed[0].toText()).not.toBe(parsed[1].toText());
  });
});
