import Common "common";

module {
  public type ListingId = Common.ListingId;
  public type Timestamp = Common.Timestamp;

  /// The two kinds of directory entries.
  public type Category = {
    #estateSaleCompany;
    #upcomingEstateSale;
  };

  /// A directory listing as stored by the backend.
  public type Listing = {
    id : ListingId;
    businessName : Text;
    category : Category;
    shortDescription : Text;
    website : Text;
    phone : ?Text;
    email : ?Text;
    location : Text;
    /// Sale start date as an ISO `YYYY-MM-DD` string; only meaningful for
    /// `#upcomingEstateSale` listings.
    saleDate : ?Text;
    /// Optional sale end date as an ISO `YYYY-MM-DD` string; only meaningful
    /// for `#upcomingEstateSale` listings. When present it must be on or after
    /// `saleDate`.
    saleEndDate : ?Text;
    createdAt : Timestamp;
  };

  /// A listing as returned to the public directory, with derived display state.
  public type ListingView = {
    id : ListingId;
    businessName : Text;
    category : Category;
    shortDescription : Text;
    website : Text;
    phone : ?Text;
    email : ?Text;
    location : Text;
    saleDate : ?Text;
    saleEndDate : ?Text;
    /// True when the listing is an upcoming estate sale whose sale start date
    /// is before today.
    isPast : Bool;
    createdAt : Timestamp;
  };

  /// Input accepted when creating a listing.
  public type ListingInput = {
    businessName : Text;
    category : Category;
    shortDescription : Text;
    website : Text;
    phone : ?Text;
    email : ?Text;
    location : Text;
    saleDate : ?Text;
    saleEndDate : ?Text;
  };

  /// Caller-visible failure modes for listing mutations.
  public type ListingError = {
    #notAuthorized;
    #notFound : ListingId;
    #invalidInput : Text;
  };
};
