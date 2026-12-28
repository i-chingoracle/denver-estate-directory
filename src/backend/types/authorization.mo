import Principal "mo:core/Principal";

module {
  /// The primary fixed owner principal — the site owner's Internet Identity.
  ///
  /// The owner has verified that their Internet Identity derives the SAME
  /// principal on the live address (denver-estate-directory-s8a.caffeine.xyz)
  /// as on the preview address, so one literal covers both deployments.
  ///
  /// `Principal.fromText` is a call, not a static expression, so the literal is
  /// produced by a function and evaluated at each use site (M0014-safe).
  public func adminPrincipal() : Principal {
    Principal.fromText("im2ot-funor-6frfc-q3yfe-nvcop-2dkf2-c3gch-lvhwu-4eriv-szwad-jqe");
  };

  /// The second fixed owner principal, recognized as admin alongside
  /// `adminPrincipal()`. Like the primary literal it is hard-wired in source and
  /// evaluated at each use site (M0014-safe).
  public func secondaryAdminPrincipal() : Principal {
    Principal.fromText("x4dnw-x7vaq-x2pj2-e5psk-uesjz-zpjto-4sxfc-3amcp-3zfw3-pcs3n-tae");
  };

  /// The fixed owner set, holding both owner principals. Every entry is a
  /// compile-time literal; no runtime derivation origin is read and no
  /// arbitrary principal is accepted.
  public func adminPrincipals() : [Principal] {
    [adminPrincipal(), secondaryAdminPrincipal()];
  };

  /// True for either fixed owner principal. Anonymous and signed-in
  /// non-owner callers both get `false`; this never traps.
  public func isAdmin(caller : Principal) : Bool {
    adminPrincipals().any(func(owner) = caller == owner);
  };
};
