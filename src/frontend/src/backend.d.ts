import type { Principal } from "@icp-sdk/core/principal";
export interface Some<T> {
    __kind__: "Some";
    value: T;
}
export interface None {
    __kind__: "None";
}
export type Option<T> = Some<T> | None;
export type BackupError = {
    __kind__: "invalidFormat";
    invalidFormat: string;
} | {
    __kind__: "notAuthorized";
    notAuthorized: null;
} | {
    __kind__: "invalidDocument";
    invalidDocument: string;
};
export interface Cell {
    value: Value;
    name: string;
}
export type Error_ = {
    __kind__: "FrontendOriginsNotConfigured";
    FrontendOriginsNotConfigured: null;
} | {
    __kind__: "MixedSsoSources";
    MixedSsoSources: {
        otherKeys: Array<string>;
        ssoKeys: Array<string>;
    };
} | {
    __kind__: "Stale";
    Stale: {
        ageNs: bigint;
    };
} | {
    __kind__: "MalformedCandid";
    MalformedCandid: null;
} | {
    __kind__: "AmbiguousAttribute";
    AmbiguousAttribute: {
        field: string;
        sources: Array<string>;
    };
} | {
    __kind__: "NoAttributes";
    NoAttributes: null;
} | {
    __kind__: "UnknownNonce";
    UnknownNonce: null;
} | {
    __kind__: "UntrustedSsoSource";
    UntrustedSsoSource: {
        domain: string;
    };
} | {
    __kind__: "MissingField";
    MissingField: string;
} | {
    __kind__: "FrontendOriginMismatch";
    FrontendOriginMismatch: {
        got: string;
        expected: Array<string>;
    };
};
export type ListingError = {
    __kind__: "notAuthorized";
    notAuthorized: null;
} | {
    __kind__: "invalidInput";
    invalidInput: string;
} | {
    __kind__: "notFound";
    notFound: ListingId;
};
export type ListingId = bigint;
export interface ListingInput {
    saleEndDate?: string;
    businessName: string;
    email?: string;
    website: string;
    shortDescription: string;
    category: Category;
    phone?: string;
    location: string;
    saleDate?: string;
}
export interface ListingView {
    id: ListingId;
    saleEndDate?: string;
    createdAt: Timestamp;
    businessName: string;
    isPast: boolean;
    email?: string;
    website: string;
    shortDescription: string;
    category: Category;
    phone?: string;
    location: string;
    saleDate?: string;
}
export type Result = {
    __kind__: "ok";
    ok: ListingView;
} | {
    __kind__: "err";
    err: ListingError;
};
export type Result_1 = {
    __kind__: "ok";
    ok: null;
} | {
    __kind__: "err";
    err: BackupError;
};
export type Result_2 = {
    __kind__: "ok";
    ok: string;
} | {
    __kind__: "err";
    err: BackupError;
};
export type Result_3 = {
    __kind__: "ok";
    ok: null;
} | {
    __kind__: "err";
    err: ListingError;
};
export type Result_4 = {
    __kind__: "ok";
    ok: null;
} | {
    __kind__: "err";
    err: Error_;
};
export interface Result__1 {
    hasMore: boolean;
    rows: Array<Array<Cell>>;
}
export type Timestamp = bigint;
export type Value = {
    __kind__: "int";
    int: bigint;
} | {
    __kind__: "nat";
    nat: bigint;
} | {
    __kind__: "float";
    float: number;
} | {
    __kind__: "bool";
    bool: boolean;
} | {
    __kind__: "null";
    null: null;
} | {
    __kind__: "text";
    text: string;
};
export enum Category {
    estateSaleCompany = "estateSaleCompany",
    upcomingEstateSale = "upcomingEstateSale"
}
export enum UserRole {
    admin = "admin",
    user = "user",
    guest = "guest"
}
export interface backendInterface {
    assignCallerUserRole(user: Principal, role: UserRole): Promise<void>;
    /**
     * / Admin only: create a listing.
     */
    createListing(input: ListingInput): Promise<Result>;
    /**
     * / Admin only: delete a listing.
     */
    deleteListing(id: ListingId): Promise<Result_3>;
    execute(qJson: string): Promise<Result__1>;
    /**
     * / Owner only: returns the full directory as a single JSON backup document.
     */
    exportBackup(): Promise<Result_2>;
    /**
     * / The fixed owner principal. Public so the frontend can show which
     * / principal owns the directory.
     */
    getAdminPrincipal(): Promise<Principal>;
    /**
     * / Static Markdown documentation of the backend's public API.
     */
    getApiDoc(): Promise<string>;
    getCallerUserRole(): Promise<UserRole>;
    /**
     * / Public directory: a single listing by id.
     */
    getListing(id: ListingId): Promise<ListingView | null>;
    /**
     * / Owner only: validates a backup document and replaces the entire directory
     * / with its contents. All-or-nothing.
     */
    importBackup(document_: string): Promise<Result_1>;
    /**
     * / True only for the fixed owner principal. Anonymous and signed-in
     * / non-owner callers both get `false`; this never traps.
     */
    isCallerAdmin(): Promise<boolean>;
    /**
     * / Public directory: every listing, newest first. Anonymous callers allowed.
     */
    listListings(): Promise<Array<ListingView>>;
    schema(): Promise<string>;
    /**
     * / Admin only: edit an existing listing.
     */
    updateListing(id: ListingId, input: ListingInput): Promise<Result>;
}
