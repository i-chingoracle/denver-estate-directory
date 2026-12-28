import List "mo:core/List";
import Time "mo:core/Time";
import Types "../types/listings";

module {
  /// Today's date as an ISO `YYYY-MM-DD` string, derived from a nanosecond
  /// timestamp. Used to decide whether an upcoming sale date is in the past.
  func todayIso(now : Types.Timestamp) : Text {
    let secondsPerDay : Int = 86_400;
    let nanosPerSecond : Int = 1_000_000_000;

    let totalSeconds = now / nanosPerSecond;
    let daysSinceEpoch = totalSeconds / secondsPerDay;

    // Civil date from days since 1970-01-01 (Howard Hinnant's algorithm).
    let z = daysSinceEpoch + 719_468;
    let era = (if (z >= 0) { z } else { z - 146_096 }) / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if (mp < 10) { mp + 3 } else { mp - 9 };
    let year = if (m <= 2) { y + 1 } else { y };

    pad4(year) # "-" # pad2(m) # "-" # pad2(d);
  };

  /// Zero-pads a non-negative integer to at least two digits.
  func pad2(value : Int) : Text {
    if (value < 10) { "0" # value.toText() } else { value.toText() };
  };

  /// Zero-pads a non-negative integer to at least four digits.
  func pad4(value : Int) : Text {
    if (value < 10) {
      "000" # value.toText();
    } else if (value < 100) {
      "00" # value.toText();
    } else if (value < 1_000) {
      "0" # value.toText();
    } else {
      value.toText();
    };
  };

  /// True when the listing is an upcoming estate sale whose sale start date is
  /// before today. A missing or malformed date is never treated as past.
  func isPast(listing : Types.Listing, now : Types.Timestamp) : Bool {
    switch (listing.category) {
      case (#upcomingEstateSale) {
        switch (listing.saleDate) {
          case (?start) { start < todayIso(now) };
          case null { false };
        };
      };
      case (#estateSaleCompany) { false };
    };
  };

  /// Projects a stored listing into its public view, deriving `isPast`.
  func toView(listing : Types.Listing, now : Types.Timestamp) : Types.ListingView {
    {
      id = listing.id;
      businessName = listing.businessName;
      category = listing.category;
      shortDescription = listing.shortDescription;
      website = listing.website;
      phone = listing.phone;
      email = listing.email;
      location = listing.location;
      saleDate = listing.saleDate;
      saleEndDate = listing.saleEndDate;
      isPast = isPast(listing, now);
      createdAt = listing.createdAt;
    };
  };

  /// Returns every listing as a public view, newest first.
  public func listListings(listings : List.List<Types.Listing>) : [Types.ListingView] {
    let now = Time.now();
    let views = listings.toArray().map(func listing = toView(listing, now));
    views.sort(func (a, b) = if (a.createdAt > b.createdAt) { #less } else if (a.createdAt < b.createdAt) { #greater } else { #equal });
  };

  /// Returns a single listing view, or null when the id is unknown.
  public func getListing(listings : List.List<Types.Listing>, id : Types.ListingId) : ?Types.ListingView {
    switch (listings.find(func listing = listing.id == id)) {
      case (?listing) { ?toView(listing, Time.now()) };
      case null { null };
    };
  };

  /// Creates a listing and returns its new view.
  public func createListing(
    listings : List.List<Types.Listing>,
    state : { var nextListingId : Nat },
    input : Types.ListingInput,
    now : Types.Timestamp,
  ) : Types.ListingView {
    let id = state.nextListingId;
    state.nextListingId := id + 1;
    let listing : Types.Listing = {
      id;
      businessName = input.businessName;
      category = input.category;
      shortDescription = input.shortDescription;
      website = input.website;
      phone = input.phone;
      email = input.email;
      location = input.location;
      saleDate = input.saleDate;
      saleEndDate = input.saleEndDate;
      createdAt = now;
    };
    listings.add(listing);
    toView(listing, now);
  };

  /// Replaces an existing listing's fields and returns its updated view.
  public func updateListing(
    listings : List.List<Types.Listing>,
    id : Types.ListingId,
    input : Types.ListingInput,
  ) : ?Types.ListingView {
    switch (listings.find(func listing = listing.id == id)) {
      case (?existing) {
        let updated : Types.Listing = {
          id = existing.id;
          businessName = input.businessName;
          category = input.category;
          shortDescription = input.shortDescription;
          website = input.website;
          phone = input.phone;
          email = input.email;
          location = input.location;
          saleDate = input.saleDate;
          saleEndDate = input.saleEndDate;
          createdAt = existing.createdAt;
        };
        let snapshot = listings.toArray();
        listings.clear();
        for (listing in snapshot.values()) {
          if (listing.id == id) { listings.add(updated) } else { listings.add(listing) };
        };
        ?toView(updated, Time.now());
      };
      case null { null };
    };
  };

  /// Removes a listing; returns true when one was removed.
  public func deleteListing(listings : List.List<Types.Listing>, id : Types.ListingId) : Bool {
    var removed = false;
    let snapshot = listings.toArray();
    listings.clear();
    for (listing in snapshot.values()) {
      if (listing.id == id) { removed := true } else { listings.add(listing) };
    };
    removed;
  };

  /// Seeds the initial sample Denver metro listings when the directory is empty.
  public func seedSampleListings(
    listings : List.List<Types.Listing>,
    state : { var nextListingId : Nat },
    now : Types.Timestamp,
  ) : () {
    if (listings.size() > 0) { return };

    let samples : [Types.ListingInput] = [
      {
        businessName = "Mile High Estate Sales";
        category = #estateSaleCompany;
        shortDescription = "Full-service estate liquidation across the Denver metro area.";
        website = "https://milehighestatesales.example.com";
        phone = ?"303-555-0101";
        email = ?"info@milehighestatesales.example.com";
        location = "Denver, CO";
        saleDate = null;
        saleEndDate = null;
      },
      {
        businessName = "Front Range Estate Liquidators";
        category = #estateSaleCompany;
        shortDescription = "Family-run estate sale company serving Boulder and Denver counties.";
        website = "https://frontrangeestate.example.com";
        phone = ?"720-555-0142";
        email = ?"hello@frontrangeestate.example.com";
        location = "Boulder, CO";
        saleDate = null;
        saleEndDate = null;
      },
      {
        businessName = "Cherry Creek Estate Sale";
        category = #upcomingEstateSale;
        shortDescription = "Three-day sale featuring mid-century furniture and fine art.";
        website = "https://cherrycreekestate.example.com";
        phone = ?"303-555-0177";
        email = ?"sales@cherrycreekestate.example.com";
        location = "Denver, CO";
        saleDate = ?"2026-10-03";
        saleEndDate = ?"2026-10-05";
      },
      {
        businessName = "Highlands Ranch Downsizing Sale";
        category = #upcomingEstateSale;
        shortDescription = "Two-day downsizing sale with tools, antiques, and household goods.";
        website = "https://hrdownsizing.example.com";
        phone = ?"720-555-0198";
        email = ?"contact@hrdownsizing.example.com";
        location = "Highlands Ranch, CO";
        saleDate = ?"2026-11-14";
        saleEndDate = ?"2026-11-15";
      },
      {
        businessName = "Aurora Antique Estate Sale";
        category = #upcomingEstateSale;
        shortDescription = "Weekend estate sale with a large collection of vintage glassware.";
        website = "https://auroraantique.example.com";
        phone = ?"303-555-0123";
        email = ?"info@auroraantique.example.com";
        location = "Aurora, CO";
        saleDate = ?"2026-08-22";
        saleEndDate = ?"2026-08-24";
      },
    ];

    for (input in samples.values()) {
      ignore createListing(listings, state, input, now);
    };
  };
};
