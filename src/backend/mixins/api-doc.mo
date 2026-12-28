mixin () {
  /// Static Markdown documentation of the backend's public API.
  public query func getApiDoc() : async Text {
    let doc = "\n# Denver Estate Sale Directory — Backend API

A public directory of estate sale companies and upcoming estate sales in the
Denver, Colorado metro area. Visitors browse and search without signing in;
only the site owners (admins) can create, edit, or delete listings.

## Public browse methods (anonymous callers allowed)

### `listListings() : async [ListingView]`
Returns every listing, newest first. No authentication required.

### `getListing(id : ListingId) : async ?ListingView`
Returns one listing by id, or `null` when the id is unknown.

### `ListingView`
```
{
  id : Nat;
  businessName : Text;
  category : { #estateSaleCompany; #upcomingEstateSale };
  shortDescription : Text;
  website : Text;
  phone : ?Text;
  email : ?Text;
  location : Text;
  saleDate : ?Text;      // ISO YYYY-MM-DD start date, only for #upcomingEstateSale
  saleEndDate : ?Text;   // ISO YYYY-MM-DD end date, only for #upcomingEstateSale
  isPast : Bool;         // true when an upcoming sale start date is before today
  createdAt : Int;       // nanoseconds since the Unix epoch
}
```
`saleDate` is the sale's start date and `saleEndDate` is its optional end date;
a single-day sale has `saleEndDate = null` and displays only the start date.
`isPast` is derived at read time from the current date, so a listing whose sale
start date has passed stays visible and is marked past rather than removed.

## Admin methods (fixed owner principals only)

All three return `Result.Result<_, ListingError>` where
`ListingError = { #notAuthorized; #notFound : Nat; #invalidInput : Text }`.
`#notAuthorized` is returned (not trapped) when the caller is not one of the
fixed owner principals, so a caller can branch on it.

### `createListing(input : ListingInput) : async Result<ListingView, ListingError>`
Creates a listing. `ListingInput` carries `businessName`, `category`,
`shortDescription`, `website`, `phone`, `email`, `location`, `saleDate`, and
`saleEndDate`. Business name, short description, website, and location are
required; an `#upcomingEstateSale` also requires a `saleDate`. `saleEndDate` is
optional; when provided it must be non-blank and on or after `saleDate`.

### `updateListing(id : ListingId, input : ListingInput) : async Result<ListingView, ListingError>`
Replaces every editable field of an existing listing. Returns `#notFound(id)`
when the id is unknown.

### `deleteListing(id : ListingId) : async Result<(), ListingError>`
Removes a listing. Returns `#notFound(id)` when the id is unknown.

## Backup and restore (fixed owner principals only)

Both methods return `Result.Result<_, BackupError>` where
`BackupError = { #notAuthorized; #invalidFormat : Text; #invalidDocument : Text }`.
`#notAuthorized` is returned (not trapped) when the caller is not one of the
fixed owner principals.

### `exportBackup() : async Result<Text, BackupError>`
Returns the entire directory as a single JSON backup document. The document
carries a format marker (`denver-estate-directory-backup`), a schema version
(`1`), the time it was taken (`takenAt`, nanoseconds since the Unix epoch), the
`nextListingId` counter, the access-control state, and every listing with all
of its fields — including `id` and `createdAt`. Because ids and the counter are
preserved, restoring a backup keeps existing listing links working.

The document is a JSON object with exactly these fields:

```
{
  \"format\": \"denver-estate-directory-backup\",
  \"version\": 1,
  \"takenAt\": <Int>,                 // nanoseconds since the Unix epoch
  \"nextListingId\": <Nat>,
  \"accessControlState\": {           // nested object, not a string
    \"adminAssigned\": <Bool>,
    \"userRoles\": [[<principal text>, \"admin\" | \"user\" | \"guest\"], ...]
  },
  \"listings\": [
    {
      \"id\": <Nat>,
      \"businessName\": <Text>,
      \"category\": \"estateSaleCompany\" | \"upcomingEstateSale\",
      \"shortDescription\": <Text>,
      \"website\": <Text>,
      \"phone\": <Text> | null,
      \"email\": <Text> | null,
      \"location\": <Text>,
      \"saleDate\": <Text> | null,     // ISO YYYY-MM-DD
      \"saleEndDate\": <Text> | null,  // ISO YYYY-MM-DD
      \"createdAt\": <Int>             // nanoseconds since the Unix epoch
    }, ...
  ]
}
```

### `importBackup(document : Text) : async Result<(), BackupError>`
Validates a backup document and replaces the **entire** directory with its
contents, restoring the id counter and the access-control state. Restore is
all-or-nothing: a document that cannot be read as a backup document at all
(bad JSON, not a JSON object, a missing or wrongly-typed field, an unreadable
listing) returns `#invalidFormat(message)`, and a readable document that is not
a valid backup for this directory (wrong format marker, unsupported version)
returns `#invalidDocument(message)`. In both cases the existing directory is
left untouched. A successful restore is destructive: it discards every listing
not present in the document.

The restored `nextListingId` is raised to at least one past the highest restored
listing id, so a document whose counter is behind its listings cannot cause a
later `createListing` to collide with a restored id. The document's own counter
is used only when it is already ahead of every restored id.

## Admin identity methods

### `isCallerAdmin() : async Bool` (query)
`true` when the caller is one of the fixed owner principals, `false` for every
other caller — anonymous and signed-in alike. It never traps.

### `getAdminPrincipal() : async Principal` (query)
Returns the primary fixed owner principal, so a client can show which principal
owns the directory. No authentication required.

## Authentication and authorization

Admin access is **hard-wired to two fixed owner principals**. Those two
principals are the only admins, permanently: no sign-in order, role assignment,
or other caller can ever change who is admin. `createListing`, `updateListing`,
and `deleteListing` compare the caller directly against that fixed allow-list
and return `#notAuthorized` for everyone else. The public browse methods never
require a signature.

The owners have verified that their Internet Identity derives the same
principal on the live address as on the preview address, so compile-time
principal literals cover both deployments. The backend never reads the
derivation origin at runtime and never accepts an arbitrary principal.

The app's frontend pins an Internet Identity derivation origin, published at
`/.well-known/ii-derivation-origin` when available. An agent that already holds
the user's Internet Identity authorization derives the correct per-app
principal against that origin, for example:

```
icp identity link web <name> --app <host>
```

Such a delegation acts with the user's full authority in this app until it
expires.

### Registration prerequisite

The backend still carries the `caffeineai-authorization` access-control state
and its sign-in endpoints (`_initialize_access_control`,
`_internet_identity_sign_in_start`, `_internet_identity_sign_in_finish`,
`getCallerUserRole`, `assignCallerUserRole`), which the app's own frontend uses
to sign users in. That state does **not** grant directory admin: the first
signed-in caller to initialize is recorded as `#admin` in the access-control
state, but the directory's admin checks ignore that role entirely and compare
the caller against the fixed owner allow-list, so no role assignment can make a
principal a directory admin.

A direct API caller must call `_initialize_access_control` once as a signed-in
caller before any role-guarded call, including the guarded query
`getCallerUserRole`. `getCallerUserRole` reports `#guest` for an anonymous
caller and traps with `User is not registered` for a signed-in but unregistered
caller. `isCallerAdmin` is **not** role-guarded: it compares the caller against
the fixed owner allow-list and returns `false` (never traps) for anonymous and
signed-in unregistered callers alike.

A caller can be unregistered even when the app already knows it: registration
happens only through the app's own frontend, so a principal that never signed in
there is unregistered even if it belongs to one of the app's owners. A signed-in
caller derived against a different origin is a different principal than the one
the frontend registered.

## Units and encodings

- `ListingId` is a `Nat` assigned by the backend, starting at 0.
- `createdAt` is an `Int` in nanoseconds since the Unix epoch.
- `saleDate` is an ISO `YYYY-MM-DD` `Text` string, or `null`.
- `saleEndDate` is an ISO `YYYY-MM-DD` `Text` string, or `null`.
- `phone` and `email` are optional `Text`; `null` means not provided.
- `category` is a variant, not a string.

## Mutation retry safety

`createListing` is **not** idempotent: each successful call allocates a new id
and appends a new listing, so a retried call creates a duplicate. `updateListing`
and `deleteListing` are idempotent in effect — repeating an update with the same
input leaves the same state, and repeating a delete returns `#notFound(id)`.
Deletion is destructive and cannot be undone.

`exportBackup` is a read-only snapshot and safe to retry. `importBackup` is
**destructive**: it replaces the whole directory, so a retried call with the
same document leaves the same state, but a retry after a failure is unnecessary
— a failed restore changes nothing. Restoring an older backup discards every
listing created since it was taken.

## Persistence and upgrades

All backend state is persistent and survives canister upgrades. The actor
declares three fields — `accessControlState`, `listings`, and `state` — and the
build compiles with `--default-persistent-actors`, so each is a stable variable
rather than a transient one. Nothing that holds user data is lost on upgrade.

The Enhanced Migration chain in `src/backend/migrations` carries all three
fields across the upgrade. Adding the optional `saleEndDate` field to `Listing`
is a stable-compatible extension: existing listings carry `saleEndDate = null`
and continue to display only their start date.

## Errors, traps, and limits

- `#notAuthorized` — caller is not one of the fixed owner principals.
- `#notFound(id)` — no listing with that id.
- `#invalidInput(message)` — a required field is missing or blank, or an
  `#upcomingEstateSale` end date is blank or earlier than its start date.
- `#invalidFormat(message)` — a backup document could not be read as a backup
  document at all: bad JSON, not a JSON object, a missing or wrongly-typed
  field, or an unreadable listing.
- `#invalidDocument(message)` — a backup document is readable but is not a
  valid backup for this directory: wrong format marker or unsupported version.
- `getCallerUserRole` traps with `User is not registered` for a signed-in but
  unregistered caller.
- `assignCallerUserRole` traps with `Unauthorized: Only admins can assign user
  roles` when called by a non-admin.

## Data intelligence (OQL)

The `listing` entity is exposed publicly through the OQL `schema()` and
`execute()` endpoints, so the directory can be queried in natural language.

### `schema() : async Text` (query)
Returns the JSON schema of every exposed entity. The `listing` entity is
`.public_()`, so anonymous callers may read it.

### `execute(qJson : Text) : async Executor.Result` (query)
Runs a JSON-encoded query against the exposed entities. The `listing` entity is
`.public_()`, so anonymous callers may query it. The argument is a single JSON
object whose only required field is `start` (the entity name, `\"listing\"`);
optional fields are `where`, `groupBy`, `aggregate`, `orderBy`, `offset`,
`limit`, and `select`. The return value is a record, not text:

```
{
  rows : [[{ name : Text; value : Value }]];
  hasMore : Bool;
}
```

Each inner array is one row; each cell carries the column `name` and a `Value`
variant (`#null_`, `#bool`, `#nat`, `#int`, `#float`, `#text`). Look cells up by
`name`, not position. `hasMore` is `true` when the result was truncated by
`limit`; page with `offset`. A malformed query or an unknown entity name traps
rather than returning an error variant, so validate the JSON before sending it.

### `listing` entity columns

| Column | Type | Notes |
| --- | --- | --- |
| `id` | Nat | Primary key, assigned by the backend. |
| `businessName` | Text | |
| `category` | Text | Variant tag text: `estateSaleCompany` or `upcomingEstateSale`. |
| `shortDescription` | Text | |
| `website` | Text | |
| `phone` | Text | Empty string when absent. |
| `email` | Text | Empty string when absent. |
| `location` | Text | |
| `saleDate` | Text | ISO `YYYY-MM-DD` start date, or empty string when absent. |
| `saleEndDate` | Text | ISO `YYYY-MM-DD` end date, or empty string when absent. |
| `createdAt` | Int | Nanoseconds since the Unix epoch. |

Optional fields (`phone`, `email`, `saleDate`, `saleEndDate`) are reported as
empty strings when absent, and `category` is reported as its variant tag text.
The derived `isPast` flag is **not** an OQL column — it is computed only by the
browse methods, so a query over `saleDate` must compare dates itself.
";
    doc;
  };
};
