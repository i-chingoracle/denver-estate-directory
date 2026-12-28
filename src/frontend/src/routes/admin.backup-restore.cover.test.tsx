import type { BackupError, Result_1, Result_2 } from "@/backend";
import { createMockActor, makeListing, renderApp } from "@/test/harness";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Current-change coverage for the owner-only "Backup & restore" section.
 *
 * The accepted change adds a Backup & restore panel below the admin listings
 * table: one click downloads a single JSON backup of the whole directory, and
 * choosing a backup file shows a preview that must be explicitly confirmed
 * before anything is written. The characterization suite
 * (`admin.backup-restore.characterization.test.tsx`) protects the admin
 * behavior that must survive the addition; this file covers the addition
 * itself:
 *
 *   - the owner sees the section with a download control and a file picker;
 *   - export sends the document to a download named with the app name and the
 *     taken-at date/time, and confirms how many listings were included;
 *   - an export failure shows an inline error and downloads nothing;
 *   - a valid backup file shows a preview with its taken-at time and listing
 *     count, and nothing is written until the owner confirms;
 *   - confirming sends the exact document to `importBackup` and refreshes the
 *     admin table with the restored listings;
 *   - canceling a pending restore returns to the normal admin view;
 *   - a malformed or non-backup file is rejected inline and never reaches the
 *     backend;
 *   - anonymous visitors and signed-in non-owners never see the controls.
 *
 * The backend actor is a typed local mock, so this proves the frontend's
 * rendering, download, and call contract — not the canister. The canister's own
 * `exportBackup`/`importBackup` behavior is exercised by the PocketIC lane.
 */
const authState = {
  principalId: null as string | null,
  isAuthenticated: false,
  isInitializing: false,
  isLoggingIn: false,
  isLoginError: false,
  loginError: null as unknown,
  signIn: vi.fn(),
  signOut: vi.fn(),
};

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => authState,
}));

function setAuth(overrides: Partial<typeof authState>) {
  Object.assign(authState, {
    principalId: null,
    isAuthenticated: false,
    isInitializing: false,
    isLoggingIn: false,
    isLoginError: false,
    loginError: null,
    signIn: vi.fn(),
    signOut: vi.fn(),
    ...overrides,
  });
}

/** Sign in as the owner the backend reports as admin. */
function setOwner() {
  setAuth({ isAuthenticated: true, principalId: "owner-principal" });
}

/**
 * A backup document in the shape the backend's `exportBackup` produces. The
 * frontend only reads `format`, `version`, `takenAt`, `nextListingId`, and the
 * listings' preview fields, so the rest is carried through verbatim.
 */
function backupDocument(options: {
  takenAt: bigint;
  nextListingId: bigint;
  listings: Array<{
    id: bigint;
    businessName: string;
    category: string;
    location: string;
    createdAt: bigint;
  }>;
}): string {
  return JSON.stringify({
    format: "denver-estate-directory-backup",
    version: 1,
    takenAt: options.takenAt.toString(),
    nextListingId: options.nextListingId.toString(),
    accessControlState: { adminAssigned: true, userRoles: [] },
    listings: options.listings.map((listing) => ({
      ...listing,
      id: listing.id.toString(),
      createdAt: listing.createdAt.toString(),
      shortDescription: "Restored from a backup.",
      website: "https://restored.example",
      phone: null,
      email: null,
      saleDate: null,
      saleEndDate: null,
    })),
  });
}

/** A `File` whose `text()` resolves to the given contents. */
function backupFile(name: string, contents: string): File {
  const file = new File([contents], name, { type: "application/json" });
  // jsdom's `File` does not implement `text()`; the component reads the file
  // through it, so provide the same behavior a browser would.
  Object.defineProperty(file, "text", {
    value: () => Promise.resolve(contents),
  });
  return file;
}

/** A `File` whose `text()` rejects, standing in for an unreadable file. */
function unreadableFile(name: string): File {
  const file = new File([""], name, { type: "application/json" });
  Object.defineProperty(file, "text", {
    value: () => Promise.reject(new Error("could not read")),
  });
  return file;
}

/**
 * Capture the anchor click the export path uses to trigger a download.
 *
 * jsdom implements neither `URL.createObjectURL` nor `URL.revokeObjectURL`, so
 * both are stubbed here; the component calls them before it clicks the anchor.
 */
function captureDownload() {
  const clicks: HTMLAnchorElement[] = [];
  // jsdom has no `URL.createObjectURL`/`revokeObjectURL` at all, so these are
  // assigned rather than spied on.
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    writable: true,
    value: vi.fn(() => "blob:test-download"),
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    writable: true,
    value: vi.fn(() => {}),
  });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
    function (this: HTMLAnchorElement) {
      clicks.push(this);
    },
  );
  return { clicks };
}

const TAKEN_AT = 1_700_000_000_000_000_000n;

describe("admin backup & restore", () => {
  beforeEach(() => {
    setAuth({});
    vi.restoreAllMocks();
  });

  it("shows the owner a Backup & restore section with a download control and a file picker", async () => {
    setOwner();
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => [makeListing({ id: 1n })]),
    });

    renderApp("/admin", actor);

    const section = await screen.findByTestId(
      "admin.backup_restore.section",
    );
    expect(section).toBeInTheDocument();
    expect(
      within(section).getByTestId("admin.backup_restore.export_button"),
    ).toBeInTheDocument();
    expect(
      within(section).getByTestId("admin.backup_restore.upload_button"),
    ).toBeInTheDocument();
    expect(
      within(section).getByTestId("admin.backup_restore.file_input"),
    ).toHaveAttribute("type", "file");
  });

  it("downloads a JSON backup named with the app name and taken-at time and confirms the count", async () => {
    const user = userEvent.setup();
    setOwner();
    const document = backupDocument({
      takenAt: TAKEN_AT,
      nextListingId: 3n,
      listings: [
        {
          id: 1n,
          businessName: "Mile High Estate Sales",
          category: "estateSaleCompany",
          location: "Denver",
          createdAt: 1_600_000_000_000_000_000n,
        },
        {
          id: 2n,
          businessName: "Cherry Creek Estate Sale",
          category: "upcomingEstateSale",
          location: "Cherry Creek, Denver",
          createdAt: 1_600_000_000_000_000_001n,
        },
      ],
    });
    const exportBackup = vi.fn(
      async (): Promise<Result_2> => ({ __kind__: "ok", ok: document }),
    );
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => []),
      exportBackup,
    });
    const { clicks } = captureDownload();

    renderApp("/admin", actor);
    await screen.findByTestId("admin.backup_restore.section");

    await user.click(screen.getByTestId("admin.backup_restore.export_button"));

    await waitFor(() => {
      expect(exportBackup).toHaveBeenCalledTimes(1);
    });
    // The download is named with the app name and the backup's date/time.
    await waitFor(() => {
      expect(clicks).toHaveLength(1);
    });
    expect(clicks[0].download).toMatch(
      /^denver-estate-directory-backup-\d{8}-\d{4}\.json$/,
    );
    // The success confirmation names how many listings were included.
    expect(
      await screen.findByTestId("admin.backup_restore.export_success_state"),
    ).toHaveTextContent("Backup downloaded with 2 listings.");
  });

  it("shows an inline error and downloads nothing when export fails", async () => {
    const user = userEvent.setup();
    setOwner();
    const exportBackup = vi.fn(
      async (): Promise<Result_2> => ({
        __kind__: "err",
        err: { __kind__: "notAuthorized", notAuthorized: null },
      }),
    );
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => []),
      exportBackup,
    });
    const { clicks } = captureDownload();

    renderApp("/admin", actor);
    await screen.findByTestId("admin.backup_restore.section");

    await user.click(screen.getByTestId("admin.backup_restore.export_button"));

    expect(
      await screen.findByTestId("admin.backup_restore.export_error_state"),
    ).toHaveTextContent("Only the site owner can back up or restore the directory.");
    expect(clicks).toHaveLength(0);
    expect(
      screen.queryByTestId("admin.backup_restore.export_success_state"),
    ).not.toBeInTheDocument();
  });

  it("previews a valid backup and writes nothing until the owner confirms", async () => {
    const user = userEvent.setup();
    setOwner();
    const document = backupDocument({
      takenAt: TAKEN_AT,
      nextListingId: 5n,
      listings: [
        {
          id: 1n,
          businessName: "Restored Estate Sales",
          category: "estateSaleCompany",
          location: "Denver",
          createdAt: 1_600_000_000_000_000_000n,
        },
      ],
    });
    const importBackup = vi.fn(
      async (_document: string): Promise<Result_1> => ({
        __kind__: "ok",
        ok: null,
      }),
    );
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => [makeListing({ id: 1n })]),
      importBackup,
    });

    renderApp("/admin", actor);
    await screen.findByTestId("admin.backup_restore.section");

    await user.upload(
      screen.getByTestId("admin.backup_restore.file_input"),
      backupFile("my-backup.json", document),
    );

    const preview = await screen.findByTestId(
      "admin.backup_restore.preview_panel",
    );
    expect(
      within(preview).getByTestId("admin.backup_restore.preview_backup_count"),
    ).toHaveTextContent("1");
    expect(
      within(preview).getByTestId("admin.backup_restore.preview_current_count"),
    ).toHaveTextContent("1");
    // The taken-at time is rendered as a real date, not the raw timestamp.
    expect(
      within(preview).getByTestId("admin.backup_restore.preview_taken_at"),
    ).toHaveTextContent("2023");

    // Nothing is written until the owner confirms.
    expect(importBackup).not.toHaveBeenCalled();
  });

  it("replaces the directory on confirm and refreshes the admin table with the restored listings", async () => {
    const user = userEvent.setup();
    setOwner();
    const document = backupDocument({
      takenAt: TAKEN_AT,
      nextListingId: 5n,
      listings: [
        {
          id: 4n,
          businessName: "Restored Estate Sales",
          category: "estateSaleCompany",
          location: "Denver",
          createdAt: 1_600_000_000_000_000_000n,
        },
      ],
    });
    const restored = makeListing({
      id: 4n,
      businessName: "Restored Estate Sales",
    });
    // The list read returns the pre-restore directory until the import lands,
    // then the restored one — so the table only shows the restored listing if
    // the mutation invalidates and refetches the listings query.
    let restoredNow = false;
    const listListings = vi.fn(async () =>
      restoredNow ? [restored] : [makeListing({ id: 1n, businessName: "Old Estate Sales" })],
    );
    const importBackup = vi.fn(
      async (_document: string): Promise<Result_1> => {
        restoredNow = true;
        return { __kind__: "ok", ok: null };
      },
    );
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings,
      importBackup,
    });

    renderApp("/admin", actor);
    await screen.findByText("Old Estate Sales");

    await user.upload(
      screen.getByTestId("admin.backup_restore.file_input"),
      backupFile("my-backup.json", document),
    );
    await screen.findByTestId("admin.backup_restore.preview_panel");

    await user.click(screen.getByTestId("admin.backup_restore.confirm_button"));

    await waitFor(() => {
      expect(importBackup).toHaveBeenCalledWith(document);
    });
    // The admin table now lists exactly the restored listings.
    expect(
      await screen.findByText("Restored Estate Sales"),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText("Old Estate Sales")).not.toBeInTheDocument();
    });
    expect(
      await screen.findByTestId("admin.backup_restore.restore_success_state"),
    ).toHaveTextContent("1 listing now live.");
    // The preview panel closes once the restore has landed.
    expect(
      screen.queryByTestId("admin.backup_restore.preview_panel"),
    ).not.toBeInTheDocument();
  });

  it("cancels a pending restore and returns to the normal admin view", async () => {
    const user = userEvent.setup();
    setOwner();
    const document = backupDocument({
      takenAt: TAKEN_AT,
      nextListingId: 5n,
      listings: [
        {
          id: 1n,
          businessName: "Restored Estate Sales",
          category: "estateSaleCompany",
          location: "Denver",
          createdAt: 1_600_000_000_000_000_000n,
        },
      ],
    });
    const importBackup = vi.fn(
      async (_document: string): Promise<Result_1> => ({
        __kind__: "ok",
        ok: null,
      }),
    );
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => [makeListing({ id: 1n })]),
      importBackup,
    });

    renderApp("/admin", actor);
    await screen.findByTestId("admin.backup_restore.section");

    await user.upload(
      screen.getByTestId("admin.backup_restore.file_input"),
      backupFile("my-backup.json", document),
    );
    await screen.findByTestId("admin.backup_restore.preview_panel");

    await user.click(
      screen.getByTestId("admin.backup_restore.cancel_restore_button"),
    );

    await waitFor(() => {
      expect(
        screen.queryByTestId("admin.backup_restore.preview_panel"),
      ).not.toBeInTheDocument();
    });
    // The normal admin view is still there and nothing was written.
    expect(screen.getByTestId("admin.page")).toBeInTheDocument();
    expect(screen.getByTestId("admin.listings_table")).toBeInTheDocument();
    expect(importBackup).not.toHaveBeenCalled();
  });

  it("rejects a malformed file inline and never calls the backend", async () => {
    const user = userEvent.setup();
    setOwner();
    const importBackup = vi.fn(
      async (_document: string): Promise<Result_1> => ({
        __kind__: "ok",
        ok: null,
      }),
    );
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => [makeListing({ id: 1n })]),
      importBackup,
    });

    renderApp("/admin", actor);
    await screen.findByTestId("admin.backup_restore.section");

    await user.upload(
      screen.getByTestId("admin.backup_restore.file_input"),
      backupFile("notes.json", "this is not json at all"),
    );

    expect(
      await screen.findByTestId("admin.backup_restore.restore_error_state"),
    ).toHaveTextContent("That file is not readable as a backup document.");
    expect(
      screen.queryByTestId("admin.backup_restore.preview_panel"),
    ).not.toBeInTheDocument();
    expect(importBackup).not.toHaveBeenCalled();
  });

  it("rejects a readable file that is not a backup document", async () => {
    const user = userEvent.setup();
    setOwner();
    const importBackup = vi.fn(
      async (_document: string): Promise<Result_1> => ({
        __kind__: "ok",
        ok: null,
      }),
    );
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => [makeListing({ id: 1n })]),
      importBackup,
    });

    renderApp("/admin", actor);
    await screen.findByTestId("admin.backup_restore.section");

    await user.upload(
      screen.getByTestId("admin.backup_restore.file_input"),
      backupFile("other.json", JSON.stringify({ hello: "world" })),
    );

    expect(
      await screen.findByTestId("admin.backup_restore.restore_error_state"),
    ).toHaveTextContent("That file is not a Denver Estate Directory backup.");
    expect(importBackup).not.toHaveBeenCalled();
  });

  it("reports an unreadable file inline and never calls the backend", async () => {
    const user = userEvent.setup();
    setOwner();
    const importBackup = vi.fn(
      async (_document: string): Promise<Result_1> => ({
        __kind__: "ok",
        ok: null,
      }),
    );
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => [makeListing({ id: 1n })]),
      importBackup,
    });

    renderApp("/admin", actor);
    await screen.findByTestId("admin.backup_restore.section");

    await user.upload(
      screen.getByTestId("admin.backup_restore.file_input"),
      unreadableFile("broken.json"),
    );

    expect(
      await screen.findByTestId("admin.backup_restore.restore_error_state"),
    ).toHaveTextContent("That file could not be read from your device.");
    expect(importBackup).not.toHaveBeenCalled();
  });

  it("surfaces a backend restore rejection inline and keeps the directory", async () => {
    const user = userEvent.setup();
    setOwner();
    const document = backupDocument({
      takenAt: TAKEN_AT,
      nextListingId: 5n,
      listings: [
        {
          id: 1n,
          businessName: "Restored Estate Sales",
          category: "estateSaleCompany",
          location: "Denver",
          createdAt: 1_600_000_000_000_000_000n,
        },
      ],
    });
    const importBackup = vi.fn(
      async (_document: string): Promise<Result_1> => ({
        __kind__: "err",
        err: {
          __kind__: "invalidDocument",
          invalidDocument: "Backup document version 9 is not supported",
        } satisfies BackupError,
      }),
    );
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => true),
      listListings: vi.fn(async () => [
        makeListing({ id: 1n, businessName: "Old Estate Sales" }),
      ]),
      importBackup,
    });

    renderApp("/admin", actor);
    await screen.findByText("Old Estate Sales");

    await user.upload(
      screen.getByTestId("admin.backup_restore.file_input"),
      backupFile("my-backup.json", document),
    );
    await screen.findByTestId("admin.backup_restore.preview_panel");

    await user.click(screen.getByTestId("admin.backup_restore.confirm_button"));

    expect(
      await screen.findByTestId("admin.backup_restore.restore_error_state"),
    ).toHaveTextContent("Backup document version 9 is not supported");
    // The directory is untouched and the preview stays open for a retry.
    expect(screen.getByText("Old Estate Sales")).toBeInTheDocument();
    expect(
      screen.getByTestId("admin.backup_restore.preview_panel"),
    ).toBeInTheDocument();
  });

  it("hides the backup and restore controls from a signed-in non-owner", async () => {
    setAuth({
      isAuthenticated: true,
      principalId: "some-other-signed-in-principal",
    });
    const exportBackup = vi.fn(async (): Promise<Result_2> => {
      throw new Error("exportBackup must not be called for a non-owner");
    });
    const importBackup = vi.fn(async (_document: string): Promise<Result_1> => {
      throw new Error("importBackup must not be called for a non-owner");
    });
    const actor = createMockActor({
      isCallerAdmin: vi.fn(async () => false),
      listListings: vi.fn(async () => [makeListing({ id: 1n })]),
      exportBackup,
      importBackup,
    });

    renderApp("/admin", actor);

    expect(
      await screen.findByTestId("admin.access_denied_state"),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId("admin.backup_restore.section"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("admin.backup_restore.export_button"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("admin.backup_restore.file_input"),
    ).not.toBeInTheDocument();
    expect(exportBackup).not.toHaveBeenCalled();
    expect(importBackup).not.toHaveBeenCalled();
  });

  it("hides the backup and restore controls from an anonymous visitor", async () => {
    const actor = createMockActor({
      listListings: vi.fn(async () => []),
    });

    renderApp("/admin", actor);

    expect(
      await screen.findByTestId("admin.access_denied_state"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("admin.sign_in_button")).toBeInTheDocument();
    expect(
      screen.queryByTestId("admin.backup_restore.section"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("admin.backup_restore.export_button"),
    ).not.toBeInTheDocument();
  });
});
