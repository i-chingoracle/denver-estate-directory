import List "mo:core/List";
import Result "mo:core/Result";
import Time "mo:core/Time";
import Types "../types/listings";
import AuthTypes "../types/authorization";
import ListingsLib "../lib/listings";

mixin (
  listings : List.List<Types.Listing>,
  state : { var nextListingId : Nat },
) {
  /// Public directory: every listing, newest first. Anonymous callers allowed.
  public query func listListings() : async [Types.ListingView] {
    ListingsLib.listListings(listings);
  };

  /// Public directory: a single listing by id.
  public query func getListing(id : Types.ListingId) : async ?Types.ListingView {
    ListingsLib.getListing(listings, id);
  };

  /// Admin only: create a listing.
  public shared ({ caller }) func createListing(input : Types.ListingInput) : async Result.Result<Types.ListingView, Types.ListingError> {
    if (not AuthTypes.isAdmin(caller)) { return #err(#notAuthorized) };
    switch (validate(input)) {
      case (?message) { #err(#invalidInput(message)) };
      case null { #ok(ListingsLib.createListing(listings, state, input, Time.now())) };
    };
  };

  /// Admin only: edit an existing listing.
  public shared ({ caller }) func updateListing(id : Types.ListingId, input : Types.ListingInput) : async Result.Result<Types.ListingView, Types.ListingError> {
    if (not AuthTypes.isAdmin(caller)) { return #err(#notAuthorized) };
    switch (validate(input)) {
      case (?message) { #err(#invalidInput(message)) };
      case null {
        switch (ListingsLib.updateListing(listings, id, input)) {
          case (?view) { #ok(view) };
          case null { #err(#notFound(id)) };
        };
      };
    };
  };

  /// Admin only: delete a listing.
  public shared ({ caller }) func deleteListing(id : Types.ListingId) : async Result.Result<(), Types.ListingError> {
    if (not AuthTypes.isAdmin(caller)) { return #err(#notAuthorized) };
    if (ListingsLib.deleteListing(listings, id)) { #ok(()) } else { #err(#notFound(id)) };
  };

  /// Returns a human-readable message when the input is unusable, else null.
  /// Requires a non-blank start date for `#upcomingEstateSale`, and rejects an
  /// end date that is blank or earlier than the start date.
  func validate(input : Types.ListingInput) : ?Text {
    if (isBlank(input.businessName)) { return ?"Business name is required." };
    if (isBlank(input.shortDescription)) { return ?"Short description is required." };
    if (isBlank(input.website)) { return ?"Website is required." };
    if (isBlank(input.location)) { return ?"Location is required." };

    switch (input.category) {
      case (#estateSaleCompany) { null };
      case (#upcomingEstateSale) {
        switch (input.saleDate) {
          case null { ?"A sale start date is required for an upcoming estate sale." };
          case (?start) {
            if (isBlank(start)) { return ?"A sale start date is required for an upcoming estate sale." };
            switch (input.saleEndDate) {
              case null { null };
              case (?end) {
                if (isBlank(end)) {
                  ?"Sale end date cannot be blank when provided.";
                } else if (end < start) {
                  ?"Sale end date must be on or after the sale start date.";
                } else {
                  null;
                };
              };
            };
          };
        };
      };
    };
  };

  /// True when the text is empty or only whitespace.
  func isBlank(value : Text) : Bool {
    value.trim(#predicate(func c = c == ' ' or c == '\t' or c == '\n' or c == '\r')).size() == 0;
  };
};
