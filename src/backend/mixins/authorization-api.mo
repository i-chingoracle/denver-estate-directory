import AccessControl "mo:caffeineai-authorization/access-control";
import Challenges "mo:identity-attributes/Internal/Challenges";
import Verify "mo:identity-attributes/Internal/Verify";
import Principal "mo:core/Principal";
import Result "mo:core/Result";
import Types "../types/authorization";

/// Sign-in endpoints plus the fixed-admin authorization surface.
///
/// This mixin replaces the package's `MixinAuthorization` so that
/// `isCallerAdmin` compares the caller directly against the hard-wired admin
/// principal instead of delegating to `AccessControl.isAdmin`, which traps
/// `User is not registered` for signed-in but unregistered callers.
mixin (accessControlState : AccessControl.AccessControlState) {
  transient let challenges = Challenges.empty();

  public shared func _internet_identity_sign_in_start() : async Blob {
    await Challenges.issue<system>(challenges)
  };

  public shared ({ caller }) func _internet_identity_sign_in_finish()
    : async Result.Result<(), Verify.Error>
  {
    AccessControl.initialize(accessControlState, caller);
    switch (Verify.verify<system>(challenges)) {
      case (#err e) #err e;
      case (#ok _attrs) #ok;
    };
  };

  public shared ({ caller }) func _initialize_access_control() : async () {
    AccessControl.initialize(accessControlState, caller);
  };

  public query ({ caller }) func getCallerUserRole() : async AccessControl.UserRole {
    AccessControl.getUserRole(accessControlState, caller);
  };

  public shared ({ caller }) func assignCallerUserRole(user : Principal, role : AccessControl.UserRole) : async () {
    AccessControl.assignRole(accessControlState, caller, user, role);
  };

  /// True only for the fixed owner principal. Anonymous and signed-in
  /// non-owner callers both get `false`; this never traps.
  public query ({ caller }) func isCallerAdmin() : async Bool {
    Types.isAdmin(caller);
  };

  /// The fixed owner principal. Public so the frontend can show which
  /// principal owns the directory.
  public query func getAdminPrincipal() : async Principal {
    Types.adminPrincipal();
  };
};
