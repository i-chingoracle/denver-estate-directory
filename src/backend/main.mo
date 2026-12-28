import AccessControl "mo:caffeineai-authorization/access-control";
import Expose "mo:caffeineai-oql/Expose";
import Entity "mo:caffeineai-oql/Entity";
import IntValue "mo:caffeineai-oql/IntValue";
import NatValue "mo:caffeineai-oql/NatValue";
import TextValue "mo:caffeineai-oql/TextValue";
import List "mo:core/List";
import Types "types/listings";
import ListingsApi "mixins/listings-api";
import BackupApi "mixins/backup-api";
import MixinAuthorization "mixins/authorization-api";
import ApiDocMixin "mixins/api-doc";

actor {
  let accessControlState : AccessControl.AccessControlState;

  let listings : List.List<Types.Listing>;
  let state : { var nextListingId : Nat };

  include ListingsApi(listings, state);
  include BackupApi(listings, state, accessControlState);
  include MixinAuthorization(accessControlState);
  include ApiDocMixin();

  include Expose({
    entities = [
      Entity.manual<Types.Listing>(
        "listing",
        func () = listings.values(),
        "Listing",
        "id",
      )
        .sample({
          id = 0;
          businessName = "";
          category = #estateSaleCompany;
          shortDescription = "";
          website = "";
          phone = null;
          email = null;
          location = "";
          saleDate = null;
          saleEndDate = null;
          createdAt = 0;
        })
        .payload("id", func l = l.id)
        .payload("businessName", func l = l.businessName)
        .payload(
          "category",
          func l = switch (l.category) {
            case (#estateSaleCompany) { "estateSaleCompany" };
            case (#upcomingEstateSale) { "upcomingEstateSale" };
          },
        )
        .payload("shortDescription", func l = l.shortDescription)
        .payload("website", func l = l.website)
        .payload("phone", func l = l.phone ?? "")
        .payload("email", func l = l.email ?? "")
        .payload("location", func l = l.location)
        .payload("saleDate", func l = l.saleDate ?? "")
        .payload("saleEndDate", func l = l.saleEndDate ?? "")
        .payload("createdAt", func l = l.createdAt)
        .public_()
        .build(),
    ];
  });
};
