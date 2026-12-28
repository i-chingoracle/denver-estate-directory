import Common "common";

module {
  public type ListingId = Common.ListingId;
  public type Timestamp = Common.Timestamp;

  /// Format marker carried by every backup document. A restore rejects any
  /// document whose marker does not match exactly.
  public let FORMAT_MARKER : Text = "denver-estate-directory-backup";

  /// Current backup document schema version.
  public let FORMAT_VERSION : Nat = 1;

  /// A single listing inside a backup document. Mirrors the stored `Listing`
  /// shape, including its id and creation timestamp, so a restore can put the
  /// directory back exactly as it was.
  public type BackupListing = {
    id : ListingId;
    businessName : Text;
    category : Text;
    shortDescription : Text;
    website : Text;
    phone : ?Text;
    email : ?Text;
    location : Text;
    saleDate : ?Text;
    saleEndDate : ?Text;
    createdAt : Timestamp;
  };

  /// The full backup document: every listing, the id counter, and the
  /// access-control state, plus the format marker and the time it was taken.
  public type BackupDocument = {
    format : Text;
    version : Nat;
    takenAt : Timestamp;
    nextListingId : Nat;
    accessControlState : Text;
    listings : [BackupListing];
  };

  /// Caller-visible failure modes for backup and restore.
  public type BackupError = {
    #notAuthorized;
    /// The document is not readable as a backup document at all (bad JSON,
    /// missing fields, wrong types).
    #invalidFormat : Text;
    /// The document is readable but not a valid backup for this directory
    /// (wrong format marker, unsupported version, inconsistent contents).
    #invalidDocument : Text;
  };
};
