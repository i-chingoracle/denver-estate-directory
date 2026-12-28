import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import { Link } from "@tanstack/react-router";

const CAFFEINE_URL = `https://caffeine.ai?utm_source=caffeine-footer&utm_medium=referral&utm_content=${encodeURIComponent(
  typeof window === "undefined" ? "" : window.location.hostname,
)}`;

function Wordmark() {
  return (
    <Link
      to="/"
      search={{ q: "", category: "all" }}
      data-ocid="nav.home_link"
      className="group flex items-baseline gap-2 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
    >
      <span className="font-display text-xl font-semibold tracking-tight text-foreground md:text-2xl">
        Mile High Ledger
      </span>
      <span className="hidden font-mono text-[0.625rem] uppercase tracking-[0.22em] text-muted-foreground sm:inline">
        Denver Metro
      </span>
    </Link>
  );
}

export function Layout({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isInitializing, isLoggingIn, signIn, signOut } =
    useAuth();
  const year = new Date().getFullYear();

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-40 border-b border-border bg-card">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 md:px-8">
          <Wordmark />
          <nav className="flex items-center gap-2" aria-label="Primary">
            <Link
              to="/"
              search={{ q: "", category: "all" }}
              data-ocid="nav.directory_link"
              className="hidden rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-smooth hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:inline-flex"
              activeProps={{ className: "text-foreground" }}
            >
              Directory
            </Link>
            <Link
              to="/admin"
              data-ocid="nav.admin_link"
              className="inline-flex h-9 items-center rounded-md border border-input bg-background px-3 text-sm font-medium text-foreground transition-smooth hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              activeProps={{ className: "border-primary text-primary" }}
            >
              Admin
            </Link>
            {isAuthenticated ? (
              <button
                type="button"
                onClick={signOut}
                data-ocid="nav.sign_out_button"
                className="inline-flex h-9 items-center rounded-md px-3 text-sm font-medium text-muted-foreground transition-smooth hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Sign out
              </button>
            ) : (
              <button
                type="button"
                onClick={signIn}
                disabled={isInitializing || isLoggingIn}
                data-ocid="nav.sign_in_button"
                className={cn(
                  "inline-flex h-9 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground transition-smooth hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
                )}
              >
                {isInitializing
                  ? "Loading…"
                  : isLoggingIn
                    ? "Signing in…"
                    : "Sign in"}
              </button>
            )}
          </nav>
        </div>
      </header>

      <main className="flex-1 bg-background">{children}</main>

      <footer className="border-t border-border bg-muted/50">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-3 px-4 py-12 text-center md:px-8">
          <p className="font-display text-lg font-semibold text-foreground">
            Mile High Ledger
          </p>
          <p className="max-w-xl text-sm text-muted-foreground">
            A directory of estate sale companies and upcoming estate sales
            across the Denver, Colorado metro.
          </p>
          <p className="font-mono text-xs text-muted-foreground">
            © {year}. Built with love using{" "}
            <a
              href={CAFFEINE_URL}
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-4 transition-smooth hover:text-foreground"
            >
              caffeine.ai
            </a>
          </p>
        </div>
      </footer>
    </div>
  );
}
