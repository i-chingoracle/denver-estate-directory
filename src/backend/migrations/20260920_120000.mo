import List "mo:core/List";
import AccessControl "mo:caffeineai-authorization/access-control";

module {
  type Category = {
    #estateSaleCompany;
    #upcomingEstateSale;
  };

  type Listing = {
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

  type OldActor = {};

  type NewActor = {
    accessControlState : AccessControl.AccessControlState;
    listings : List.List<Listing>;
    state : { var nextListingId : Nat };
  };

  public func migration(_old : OldActor) : NewActor {
    {
      accessControlState = AccessControl.initState();
      listings = List.empty();
      state = { var nextListingId = 0 };
    };
  };
};
