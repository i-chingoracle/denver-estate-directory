import AccessControl "mo:caffeineai-authorization/access-control";
import List "mo:core/List";
import Result "mo:core/Result";
import Time "mo:core/Time";
import Types "../types/listings";
import BackupTypes "../types/backup";
import AuthTypes "../types/authorization";
import BackupLib "../lib/backup";

mixin (
  listings : List.List<Types.Listing>,
  state : { var nextListingId : Nat },
  accessControlState : AccessControl.AccessControlState,
) {
  /// Owner only: returns the full directory as a single JSON backup document.
  public shared ({ caller }) func exportBackup() : async Result.Result<Text, BackupTypes.BackupError> {
    if (not AuthTypes.isAdmin(caller)) {
      return #err(#notAuthorized);
    };
    #ok(BackupLib.exportBackup(listings, state, accessControlState, Time.now()));
  };

  /// Owner only: validates a backup document and replaces the entire directory
  /// with its contents. All-or-nothing.
  public shared ({ caller }) func importBackup(document : Text) : async Result.Result<(), BackupTypes.BackupError> {
    if (not AuthTypes.isAdmin(caller)) {
      return #err(#notAuthorized);
    };
    BackupLib.importBackup(listings, state, accessControlState, document);
  };
};
