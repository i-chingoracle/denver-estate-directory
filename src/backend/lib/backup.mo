import AccessControl "mo:caffeineai-authorization/access-control";
import Int "mo:core/Int";
import Iter "mo:core/Iter";
import List "mo:core/List";
import Map "mo:core/Map";
import Nat "mo:core/Nat";
import Principal "mo:core/Principal";
import Result "mo:core/Result";
import Text "mo:core/Text";
import Types "../types/listings";
import BackupTypes "../types/backup";

module {
  // ---------------------------------------------------------------------------
  // Minimal JSON model, encoder, and parser.
  //
  // The backup document is a single JSON object. `mo:core` ships no JSON
  // module, so this file carries the smallest encoder/parser that covers the
  // document's shape: objects, arrays, strings, numbers, booleans, and null.
  // ---------------------------------------------------------------------------

  type JsonValue = {
    #obj : [(Text, JsonValue)];
    #array : [JsonValue];
    #string : Text;
    #number : Int;
    #bool : Bool;
    #nil;
  };

  /// Escapes a text value for inclusion inside a JSON string literal.
  func escapeJson(value : Text) : Text {
    var out = "";
    for (c in value.toIter()) {
      if (c == '\"') { out #= "\\\"" } else if (c == '\\') {
        out #= "\\\\";
      } else if (c == '\n') {
        out #= "\\n";
      } else if (c == '\r') {
        out #= "\\r";
      } else if (c == '\t') {
        out #= "\\t";
      } else if (c.toNat32() < 0x20) {
        out #= "\\u" # hex4(c.toNat32());
      } else {
        out #= c.toText();
      };
    };
    out;
  };

  /// Four-digit lowercase hex for a code point below 0x10000.
  func hex4(value : Nat32) : Text {
    let digits = "0123456789abcdef";
    let chars = digits.toArray();
    let n = value.toNat();
    Text.fromArray([
      chars[(n / 4096) % 16],
      chars[(n / 256) % 16],
      chars[(n / 16) % 16],
      chars[n % 16],
    ]);
  };

  /// Renders a JSON value. Object keys are emitted in the order given.
  func encode(value : JsonValue) : Text {
    switch (value) {
      case (#obj(fields)) {
        let parts = fields.map(func((key, field)) = "\"" # escapeJson(key) # "\":" # encode(field));
        "{" # parts.values().join(",") # "}";
      };
      case (#array(items)) {
        let parts = items.map(encode);
        "[" # parts.values().join(",") # "]";
      };
      case (#string(text)) { "\"" # escapeJson(text) # "\"" };
      case (#number(n)) { n.toText() };
      case (#bool(b)) { if (b) { "true" } else { "false" } };
      case (#nil) { "null" };
    };
  };

  /// A parsed JSON value plus the offset just past it.
  type ParseResult = { value : JsonValue; next : Nat };

  /// Parses a JSON document. Returns null when the text is not valid JSON.
  func parse(text : Text) : ?JsonValue {
    let chars = text.toArray();
    switch (parseValue(chars, skipWhitespace(chars, 0))) {
      case (?result) {
        if (skipWhitespace(chars, result.next) == chars.size()) { ?result.value } else { null };
      };
      case null { null };
    };
  };

  /// Advances past JSON whitespace starting at `from`.
  func skipWhitespace(chars : [Char], from : Nat) : Nat {
    var i = from;
    label scan while (i < chars.size()) {
      let c = chars[i];
      if (c == ' ' or c == '\t' or c == '\n' or c == '\r') { i += 1 } else { break scan };
    };
    i;
  };

  /// Parses one JSON value starting at `from`.
  func parseValue(chars : [Char], from : Nat) : ?ParseResult {
    if (from >= chars.size()) { return null };
    switch (chars[from]) {
      case ('{') { parseObject(chars, from) };
      case ('[') { parseArray(chars, from) };
      case ('\"') { parseString(chars, from) };
      case ('t') { parseLiteral(chars, from, "true", #bool(true)) };
      case ('f') { parseLiteral(chars, from, "false", #bool(false)) };
      case ('n') { parseLiteral(chars, from, "null", #nil) };
      case (_) { parseNumber(chars, from) };
    };
  };

  /// Matches a fixed keyword such as `true` or `null`.
  func parseLiteral(chars : [Char], from : Nat, word : Text, value : JsonValue) : ?ParseResult {
    let wordChars = word.toArray();
    if (from + wordChars.size() > chars.size()) { return null };
    var i = 0;
    while (i < wordChars.size()) {
      if (chars[from + i] != wordChars[i]) { return null };
      i += 1;
    };
    ?{ value; next = from + wordChars.size() };
  };

  /// Parses a JSON object into its field list.
  func parseObject(chars : [Char], from : Nat) : ?ParseResult {
    var i = skipWhitespace(chars, from + 1);
    if (i < chars.size() and chars[i] == '}') { return ?{ value = #obj([]); next = i + 1 } };

    let fields = List.empty<(Text, JsonValue)>();
    label reading loop {
      i := skipWhitespace(chars, i);
      if (i >= chars.size() or chars[i] != '\"') { return null };
      let keyResult = switch (parseString(chars, i)) {
        case (?result) { result };
        case null { return null };
      };
      let key = switch (keyResult.value) {
        case (#string(text)) { text };
        case (_) { return null };
      };
      i := skipWhitespace(chars, keyResult.next);
      if (i >= chars.size() or chars[i] != ':') { return null };
      let valueResult = switch (parseValue(chars, skipWhitespace(chars, i + 1))) {
        case (?result) { result };
        case null { return null };
      };
      fields.add((key, valueResult.value));
      i := skipWhitespace(chars, valueResult.next);
      if (i >= chars.size()) { return null };
      if (chars[i] == ',') { i += 1 } else if (chars[i] == '}') {
        i += 1;
        break reading;
      } else {
        return null;
      };
    };
    ?{ value = #obj(fields.toArray()); next = i };
  };

  /// Parses a JSON array into its item list.
  func parseArray(chars : [Char], from : Nat) : ?ParseResult {
    var i = skipWhitespace(chars, from + 1);
    if (i < chars.size() and chars[i] == ']') { return ?{ value = #array([]); next = i + 1 } };

    let items = List.empty<JsonValue>();
    label reading loop {
      let itemResult = switch (parseValue(chars, skipWhitespace(chars, i))) {
        case (?result) { result };
        case null { return null };
      };
      items.add(itemResult.value);
      i := skipWhitespace(chars, itemResult.next);
      if (i >= chars.size()) { return null };
      if (chars[i] == ',') { i += 1 } else if (chars[i] == ']') {
        i += 1;
        break reading;
      } else {
        return null;
      };
    };
    ?{ value = #array(items.toArray()); next = i };
  };

  /// Parses a JSON string literal, decoding the escapes the encoder emits.
  func parseString(chars : [Char], from : Nat) : ?ParseResult {
    var i = from + 1;
    var out = "";
    label reading loop {
      if (i >= chars.size()) { return null };
      let c = chars[i];
      if (c == '\"') {
        i += 1;
        break reading;
      } else if (c == '\\') {
        if (i + 1 >= chars.size()) { return null };
        let escaped = chars[i + 1];
        if (escaped == '\"') { out #= "\"" } else if (escaped == '\\') {
          out #= "\\";
        } else if (escaped == '/') {
          out #= "/";
        } else if (escaped == 'n') {
          out #= "\n";
        } else if (escaped == 'r') {
          out #= "\r";
        } else if (escaped == 't') {
          out #= "\t";
        } else if (escaped == 'b') {
          out #= "\u{0008}";
        } else if (escaped == 'f') {
          out #= "\u{000C}";
        } else if (escaped == 'u') {
          let code = switch (parseHex4(chars, i + 2)) {
            case (?value) { value };
            case null { return null };
          };
          out #= code.toChar().toText();
          i += 4;
        } else {
          return null;
        };
        i += 2;
      } else {
        out #= c.toText();
        i += 1;
      };
    };
    ?{ value = #string(out); next = i };
  };

  /// Reads four hex digits into a code point.
  func parseHex4(chars : [Char], from : Nat) : ?Nat32 {
    if (from + 4 > chars.size()) { return null };
    var value : Nat32 = 0;
    var i = 0;
    while (i < 4) {
      let digit = switch (hexDigit(chars[from + i])) {
        case (?value) { value };
        case null { return null };
      };
      value := value * 16 + digit;
      i += 1;
    };
    ?value;
  };

  /// Numeric value of a single hex digit.
  func hexDigit(c : Char) : ?Nat32 {
    let n = c.toNat32();
    if (n >= 48 and n <= 57) { ?(n - 48) } else if (n >= 97 and n <= 102) {
      ?(n - 87);
    } else if (n >= 65 and n <= 70) {
      ?(n - 55);
    } else {
      null;
    };
  };

  /// Parses a JSON number into an `Int`. Rejects anything that is not a
  /// well-formed integer, which is all the backup document uses.
  func parseNumber(chars : [Char], from : Nat) : ?ParseResult {
    var i = from;
    var text = "";
    if (i < chars.size() and (chars[i] == '-' or chars[i] == '+')) {
      text #= chars[i].toText();
      i += 1;
    };
    var digits = 0;
    while (i < chars.size() and chars[i].isDigit()) {
      text #= chars[i].toText();
      digits += 1;
      i += 1;
    };
    if (digits == 0) { return null };
    if (i < chars.size() and (chars[i] == '.' or chars[i] == 'e' or chars[i] == 'E')) { return null };
    switch (text.toInt()) {
      case (?n) { ?{ value = #number(n); next = i } };
      case null { null };
    };
  };

  // ---------------------------------------------------------------------------
  // Document mapping
  // ---------------------------------------------------------------------------

  /// Looks up a field in a parsed JSON object.
  func field(obj : [(Text, JsonValue)], name : Text) : ?JsonValue {
    switch (obj.find(func((key, _)) = key == name)) {
      case (?(_, value)) { ?value };
      case null { null };
    };
  };

  /// Reads a required string field.
  func stringField(obj : [(Text, JsonValue)], name : Text) : ?Text {
    switch (field(obj, name)) {
      case (?#string(text)) { ?text };
      case (_) { null };
    };
  };

  /// Reads a required integer field.
  func intField(obj : [(Text, JsonValue)], name : Text) : ?Int {
    switch (field(obj, name)) {
      case (?#number(n)) { ?n };
      case (_) { null };
    };
  };

  /// Reads a required non-negative integer field.
  func natField(obj : [(Text, JsonValue)], name : Text) : ?Nat {
    switch (intField(obj, name)) {
      case (?n) { if (n < 0) { null } else { ?n.toNat() } };
      case null { null };
    };
  };

  /// Reads an optional string field: absent or `null` becomes `null`.
  func optionalStringField(obj : [(Text, JsonValue)], name : Text) : ?(?Text) {
    switch (field(obj, name)) {
      case (null) { ?null };
      case (?#nil) { ?null };
      case (?#string(text)) { ?(?text) };
      case (_) { null };
    };
  };

  /// Reads a required boolean field.
  func boolField(obj : [(Text, JsonValue)], name : Text) : ?Bool {
    switch (field(obj, name)) {
      case (?#bool(b)) { ?b };
      case (_) { null };
    };
  };

  /// Reads a required array field.
  func arrayField(obj : [(Text, JsonValue)], name : Text) : ?[JsonValue] {
    switch (field(obj, name)) {
      case (?#array(items)) { ?items };
      case (_) { null };
    };
  };

  /// Maps a stored listing to its backup representation.
  func toBackupListing(listing : Types.Listing) : BackupTypes.BackupListing {
    {
      id = listing.id;
      businessName = listing.businessName;
      category = categoryToText(listing.category);
      shortDescription = listing.shortDescription;
      website = listing.website;
      phone = listing.phone;
      email = listing.email;
      location = listing.location;
      saleDate = listing.saleDate;
      saleEndDate = listing.saleEndDate;
      createdAt = listing.createdAt;
    };
  };

  /// The wire text for a category variant.
  func categoryToText(category : Types.Category) : Text {
    switch (category) {
      case (#estateSaleCompany) { "estateSaleCompany" };
      case (#upcomingEstateSale) { "upcomingEstateSale" };
    };
  };

  /// Parses a category variant from its wire text.
  func categoryFromText(text : Text) : ?Types.Category {
    if (text == "estateSaleCompany") { ?#estateSaleCompany } else if (text == "upcomingEstateSale") {
      ?#upcomingEstateSale;
    } else {
      null;
    };
  };

  /// The wire text for a user role.
  func roleToText(role : AccessControl.UserRole) : Text {
    switch (role) {
      case (#admin) { "admin" };
      case (#user) { "user" };
      case (#guest) { "guest" };
    };
  };

  /// Parses a user role from its wire text.
  func roleFromText(text : Text) : ?AccessControl.UserRole {
    if (text == "admin") { ?#admin } else if (text == "user") {
      ?#user;
    } else if (text == "guest") {
      ?#guest;
    } else {
      null;
    };
  };

  /// Serializes the opaque access-control state into a JSON snapshot: the
  /// `adminAssigned` flag plus every principal/role pair.
  func encodeAccessControl(state : AccessControl.AccessControlState) : JsonValue {
    let roles = state.userRoles.entries().map(
      func((principal, role)) = #array([#string(principal.toText()), #string(roleToText(role))])
    );
    #obj([
      ("adminAssigned", #bool(state.adminAssigned)),
      ("userRoles", #array(roles.toArray())),
    ]);
  };

  /// A decoded access-control snapshot, applied only after the whole document
  /// has validated.
  type AccessControlSnapshot = {
    adminAssigned : Bool;
    userRoles : [(Principal, AccessControl.UserRole)];
  };

  /// Decodes an access-control snapshot from its JSON representation.
  func decodeAccessControl(value : JsonValue) : ?AccessControlSnapshot {
    let obj = switch (value) {
      case (#obj(fields)) { fields };
      case (_) { return null };
    };
    let adminAssigned = switch (boolField(obj, "adminAssigned")) {
      case (?value) { value };
      case null { return null };
    };
    let entries = switch (arrayField(obj, "userRoles")) {
      case (?value) { value };
      case null { return null };
    };

    let roles = List.empty<(Principal, AccessControl.UserRole)>();
    for (entry in entries.values()) {
      let pair = switch (entry) {
        case (#array(items)) { items };
        case (_) { return null };
      };
      if (pair.size() != 2) { return null };
      let principalText = switch (pair[0]) {
        case (#string(text)) { text };
        case (_) { return null };
      };
      let roleText = switch (pair[1]) {
        case (#string(text)) { text };
        case (_) { return null };
      };
      if (not isPrincipalText(principalText)) { return null };
      let principal = Principal.fromText(principalText);
      let role = switch (roleFromText(roleText)) {
        case (?value) { value };
        case null { return null };
      };
      roles.add((principal, role));
    };
    ?{ adminAssigned; userRoles = roles.toArray() };
  };

  /// True when `text` is a principal text that `Principal.fromText` accepts:
  /// lowercase base32 characters, either ungrouped or in dash-separated groups
  /// of five. `Principal.fromText` traps on malformed input, so this guard runs
  /// first and lets a bad principal be reported as an invalid document instead
  /// of aborting the restore.
  func isPrincipalText(text : Text) : Bool {
    if (text.size() == 0) { return false };
    var groupLength = 0;
    var sawDash = false;
    for (c in text.toIter()) {
      if (c == '-') {
        if (groupLength != 5) { return false };
        sawDash := true;
        groupLength := 0;
      } else if (isBase32Char(c)) {
        groupLength += 1;
      } else {
        return false;
      };
    };
    if (groupLength == 0) { return false };
    // Grouped form: every non-final group was exactly 5, final group is 1..5.
    // Ungrouped form: a single run of at most 63 base32 characters.
    if (sawDash) { groupLength <= 5 } else { groupLength <= 63 };
  };

  /// True for a lowercase base32 alphabet character (`a`-`z`, `2`-`7`).
  func isBase32Char(c : Char) : Bool {
    let n = c.toNat32();
    (n >= 97 and n <= 122) or (n >= 50 and n <= 55);
  };

  /// Encodes a listing as a JSON object.
  func encodeListing(listing : BackupTypes.BackupListing) : JsonValue {
    #obj([
      ("id", #number(listing.id.toInt())),
      ("businessName", #string(listing.businessName)),
      ("category", #string(listing.category)),
      ("shortDescription", #string(listing.shortDescription)),
      ("website", #string(listing.website)),
      ("phone", optionalText(listing.phone)),
      ("email", optionalText(listing.email)),
      ("location", #string(listing.location)),
      ("saleDate", optionalText(listing.saleDate)),
      ("saleEndDate", optionalText(listing.saleEndDate)),
      ("createdAt", #number(listing.createdAt)),
    ]);
  };

  /// Encodes an optional text as a JSON string or `null`.
  func optionalText(value : ?Text) : JsonValue {
    switch (value) {
      case (?text) { #string(text) };
      case null { #nil };
    };
  };

  /// Decodes a listing from its JSON representation.
  func decodeListing(value : JsonValue) : ?Types.Listing {
    let obj = switch (value) {
      case (#obj(fields)) { fields };
      case (_) { return null };
    };
    let id = switch (natField(obj, "id")) {
      case (?value) { value };
      case null { return null };
    };
    let businessName = switch (stringField(obj, "businessName")) {
      case (?value) { value };
      case null { return null };
    };
    let categoryText = switch (stringField(obj, "category")) {
      case (?value) { value };
      case null { return null };
    };
    let category = switch (categoryFromText(categoryText)) {
      case (?value) { value };
      case null { return null };
    };
    let shortDescription = switch (stringField(obj, "shortDescription")) {
      case (?value) { value };
      case null { return null };
    };
    let website = switch (stringField(obj, "website")) {
      case (?value) { value };
      case null { return null };
    };
    let phone = switch (optionalStringField(obj, "phone")) {
      case (?value) { value };
      case null { return null };
    };
    let email = switch (optionalStringField(obj, "email")) {
      case (?value) { value };
      case null { return null };
    };
    let location = switch (stringField(obj, "location")) {
      case (?value) { value };
      case null { return null };
    };
    let saleDate = switch (optionalStringField(obj, "saleDate")) {
      case (?value) { value };
      case null { return null };
    };
    let saleEndDate = switch (optionalStringField(obj, "saleEndDate")) {
      case (?value) { value };
      case null { return null };
    };
    let createdAt = switch (intField(obj, "createdAt")) {
      case (?value) { value };
      case null { return null };
    };
    ?{
      id;
      businessName;
      category;
      shortDescription;
      website;
      phone;
      email;
      location;
      saleDate;
      saleEndDate;
      createdAt;
    };
  };

  /// Serializes the whole directory into a single JSON backup document.
  public func exportBackup(
    listings : List.List<Types.Listing>,
    state : { var nextListingId : Nat },
    accessControlState : AccessControl.AccessControlState,
    now : BackupTypes.Timestamp,
  ) : Text {
    let encodedListings = listings.toArray().map(func(listing) = encodeListing(toBackupListing(listing)));
    encode(
      #obj([
        ("format", #string(BackupTypes.FORMAT_MARKER)),
        ("version", #number(BackupTypes.FORMAT_VERSION.toInt())),
        ("takenAt", #number(now)),
        ("nextListingId", #number(state.nextListingId.toInt())),
        ("accessControlState", encodeAccessControl(accessControlState)),
        ("listings", #array(encodedListings)),
      ])
    );
  };

  /// Parses and validates a backup document, then replaces the entire
  /// directory with its contents. All-or-nothing: on any failure the existing
  /// directory is left untouched.
  public func importBackup(
    listings : List.List<Types.Listing>,
    state : { var nextListingId : Nat },
    accessControlState : AccessControl.AccessControlState,
    document : Text,
  ) : Result.Result<(), BackupTypes.BackupError> {
    let root = switch (parse(document)) {
      case (?value) { value };
      case null { return #err(#invalidFormat("Backup document is not valid JSON")) };
    };
    let obj = switch (root) {
      case (#obj(fields)) { fields };
      case (_) { return #err(#invalidFormat("Backup document must be a JSON object")) };
    };

    let format = switch (stringField(obj, "format")) {
      case (?value) { value };
      case null { return #err(#invalidFormat("Backup document is missing the format marker")) };
    };
    if (format != BackupTypes.FORMAT_MARKER) {
      return #err(#invalidDocument("Backup document has an unrecognized format marker"));
    };

    let version = switch (natField(obj, "version")) {
      case (?value) { value };
      case null { return #err(#invalidFormat("Backup document is missing its version")) };
    };
    if (version != BackupTypes.FORMAT_VERSION) {
      return #err(#invalidDocument("Backup document version " # version.toText() # " is not supported"));
    };

    let nextListingId = switch (natField(obj, "nextListingId")) {
      case (?value) { value };
      case null { return #err(#invalidFormat("Backup document is missing the listing id counter")) };
    };

    let accessControlValue = switch (field(obj, "accessControlState")) {
      case (?value) { value };
      case null { return #err(#invalidFormat("Backup document is missing the access-control state")) };
    };
    let accessControl = switch (decodeAccessControl(accessControlValue)) {
      case (?value) { value };
      case null { return #err(#invalidFormat("Backup document has an unreadable access-control state")) };
    };

    let encodedListings = switch (arrayField(obj, "listings")) {
      case (?value) { value };
      case null { return #err(#invalidFormat("Backup document is missing its listings")) };
    };

    // Decode every listing before touching live state, so a bad entry leaves
    // the directory untouched.
    let decoded = List.empty<Types.Listing>();
    for (entry in encodedListings.values()) {
      let listing = switch (decodeListing(entry)) {
        case (?value) { value };
        case null { return #err(#invalidFormat("Backup document contains an unreadable listing")) };
      };
      decoded.add(listing);
    };

    // The counter must stay ahead of every restored id, or a later create
    // would collide with a restored listing.
    let highestId = decoded.foldLeft(0, func(acc, listing) = Nat.max(acc, listing.id));
    let restoredCounter = Nat.max(nextListingId, highestId + 1);

    // All validation passed: replace the directory.
    listings.clear();
    for (listing in decoded.values()) {
      listings.add(listing);
    };
    state.nextListingId := restoredCounter;

    accessControlState.adminAssigned := accessControl.adminAssigned;
    accessControlState.userRoles.clear();
    for ((principal, role) in accessControl.userRoles.values()) {
      accessControlState.userRoles.add(principal, role);
    };

    #ok(());
  };
};
