import List "mo:core/List";
import AccessControl "mo:caffeineai-authorization/access-control";

module {
  type Category = {
    #estateSaleCompany;
    #upcomingEstateSale;
  };

  type OldListing = {
    id : Nat;
    businessName : Text;
    category : Category;
    shortDescription : Text;
    website : Text;
    phone : ?Text;
    email : ?Text;
    location : Text;
    saleDate : ?Text;
    createdAt : Int;
  };

  type NewListing = {
    id : Nat;
    businessName : Text;
    category : Category;
    shortDescription : Text;
    website : Text;
    phone : ?Text;
    email : ?Text;
    location : Text;
    saleDate : ?Text;
    saleEndDate : ?Text;
    createdAt : Int;
  };

  type OldActor = {
    accessControlState : AccessControl.AccessControlState;
    listings : List.List<OldListing>;
    state : { var nextListingId : Nat };
  };

  type NewActor = {
    accessControlState : AccessControl.AccessControlState;
    listings : List.List<NewListing>;
    state : { var nextListingId : Nat };
  };

  /// The sample Denver metro listings seeded on a fresh install. Inlined here
  /// because migrations may only import `mo:core/...` and mops packages.
  let samples : [NewListing] = [
    {
      id = 0;
      businessName = "Mile High Estate Sales";
      category = #estateSaleCompany;
      shortDescription = "Full-service estate liquidation across the Denver metro area.";
      website = "https://milehighestatesales.example.com";
      phone = ?"303-555-0101";
      email = ?"info@milehighestatesales.example.com";
      location = "Denver, CO";
      saleDate = null;
      saleEndDate = null;
      createdAt = 0;
    },
    {
      id = 1;
      businessName = "Front Range Estate Liquidators";
      category = #estateSaleCompany;
      shortDescription = "Family-run estate sale company serving Boulder and Denver counties.";
      website = "https://frontrangeestate.example.com";
      phone = ?"720-555-0142";
      email = ?"hello@frontrangeestate.example.com";
      location = "Boulder, CO";
      saleDate = null;
      saleEndDate = null;
      createdAt = 0;
    },
    {
      id = 2;
      businessName = "Cherry Creek Estate Sale";
      category = #upcomingEstateSale;
      shortDescription = "Three-day sale featuring mid-century furniture and fine art.";
      website = "https://cherrycreekestate.example.com";
      phone = ?"303-555-0177";
      email = ?"sales@cherrycreekestate.example.com";
      location = "Denver, CO";
      saleDate = ?"2026-10-03";
      saleEndDate = ?"2026-10-05";
      createdAt = 0;
    },
    {
      id = 3;
      businessName = "Highlands Ranch Downsizing Sale";
      category = #upcomingEstateSale;
      shortDescription = "Two-day downsizing sale with tools, antiques, and household goods.";
      website = "https://hrdownsizing.example.com";
      phone = ?"720-555-0198";
      email = ?"contact@hrdownsizing.example.com";
      location = "Highlands Ranch, CO";
      saleDate = ?"2026-11-14";
      saleEndDate = ?"2026-11-15";
      createdAt = 0;
    },
    {
      id = 4;
      businessName = "Aurora Antique Estate Sale";
      category = #upcomingEstateSale;
      shortDescription = "Weekend estate sale with a large collection of vintage glassware.";
      website = "https://auroraantique.example.com";
      phone = ?"303-555-0123";
      email = ?"info@auroraantique.example.com";
      location = "Aurora, CO";
      saleDate = ?"2026-08-22";
      saleEndDate = ?"2026-08-24";
      createdAt = 0;
    },
  ];

  public func migration(old : OldActor) : NewActor {
    let migrated = old.listings.map<OldListing, NewListing>(
      func(listing) = { listing with saleEndDate = null },
    );

    // Seed exactly once: only when the directory is empty (fresh install).
    // An upgrade whose listings list is already non-empty is left untouched.
    if (migrated.size() == 0) {
      for (sample in samples.values()) {
        migrated.add(sample);
      };
      {
        accessControlState = old.accessControlState;
        listings = migrated;
        state = { var nextListingId = samples.size() };
      };
    } else {
      {
        accessControlState = old.accessControlState;
        listings = migrated;
        state = old.state;
      };
    };
  };
};
