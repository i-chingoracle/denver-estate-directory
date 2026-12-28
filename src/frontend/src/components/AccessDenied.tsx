import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { Link } from "@tanstack/react-router";
import { CheckCircle2, Copy, LockKeyhole } from "lucide-react";
import { useState } from "react";

/**
 * Shown to signed-in visitors who are not the site owner, and to anonymous
 * visitors who land on a protected route.
 *
 * When a caller is signed in, their Internet Identity principal is rendered
 * here as well as on the admin page. Internet Identity derives a different
 * principal per frontend origin, so the owner can always read the exact
 * identity this address produced — even when the owner check rejects it.
 */
export function AccessDenied() {
  const { isAuthenticated, isInitializing, isLoggingIn, principalId, signIn } =
    useAuth();
  const [copied, setCopied] = useState(false);

  const handleCopyPrincipal = async () => {
    if (!principalId) return;
    try {
      await navigator.clipboard.writeText(principalId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section
      data-ocid="admin.access_denied_state"
      className="mx-auto flex w-full max-w-2xl flex-col items-center gap-6 px-4 py-20 text-center md:px-8 md:py-28"
    >
      <span className="flex size-12 items-center justify-center rounded-full border border-border bg-card text-accent">
        <LockKeyhole className="size-5" aria-hidden="true" />
      </span>
      <div className="space-y-3">
        <p className="label-eyebrow">Restricted</p>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground md:text-4xl">
          {isAuthenticated
            ? "This area is for the site owner"
            : "Sign in to manage listings"}
        </h1>
        <p className="mx-auto max-w-md text-base text-muted-foreground">
          {isAuthenticated
            ? "Your Internet Identity is signed in, but it is not the owner of this directory. Listing tools stay hidden."
            : "The admin area is protected by Internet Identity. Sign in with the owner's identity to add, edit, or remove listings."}
        </p>
      </div>

      {isAuthenticated ? (
        <div
          data-ocid="admin.principal_panel"
          className="w-full rounded-lg border border-border bg-card p-4 text-left shadow-subtle sm:max-w-md"
        >
          <p className="label-eyebrow">Your signed-in principal</p>
          <div className="mt-2 flex items-center gap-2">
            <code
              data-ocid="admin.principal_id"
              className="min-w-0 flex-1 break-all font-mono text-xs leading-relaxed text-foreground"
            >
              {principalId ?? "—"}
            </code>
            <button
              type="button"
              onClick={handleCopyPrincipal}
              disabled={!principalId}
              aria-label="Copy principal ID"
              data-ocid="admin.copy_principal_button"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-input text-muted-foreground transition-smooth hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              {copied ? (
                <CheckCircle2 aria-hidden="true" className="size-4" />
              ) : (
                <Copy aria-hidden="true" className="size-4" />
              )}
            </button>
          </div>
          <p className="mt-2 font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground">
            {copied ? "Copied to clipboard" : "Internet Identity principal"}
          </p>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-center gap-3">
        {isAuthenticated ? (
          <Button asChild variant="outline">
            <Link
              to="/"
              search={{ q: "", category: "all" }}
              data-ocid="admin.back_to_directory_link"
            >
              Back to the directory
            </Link>
          </Button>
        ) : (
          <Button
            type="button"
            onClick={signIn}
            disabled={isInitializing || isLoggingIn}
            data-ocid="admin.sign_in_button"
          >
            {isInitializing
              ? "Loading…"
              : isLoggingIn
                ? "Signing in…"
                : "Sign in with Internet Identity"}
          </Button>
        )}
      </div>
    </section>
  );
}
