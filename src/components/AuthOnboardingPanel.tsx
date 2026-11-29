"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Info,
  LogOut,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from "lucide-react";
import type { SessionStatusResponse, UserSession } from "@/types/contracts";
import { getErrorMessage } from "@/utils";
import { signInDemoFamily, signOutSession } from "@/components/api";

interface AuthOnboardingPanelProps {
  session: SessionStatusResponse | null;
  isLoadingSession?: boolean;
  redirectTo?: string;
  onSignedIn: (user: UserSession) => void;
  onSignedOut: () => void;
  onCloseModal?: () => void;
}

/**
 * Shared One UI frosted-glass authentication & onboarding panel supporting Google OAuth 2.0 + PKCE
 * when configured, honest zero-key OAuth setup guidance, and Demo Family sign-in.
 */
export function AuthOnboardingPanel({
  session,
  isLoadingSession = false,
  redirectTo = "/dashboard",
  onSignedIn,
  onSignedOut,
  onCloseModal,
}: AuthOnboardingPanelProps) {
  const [name, setName] = useState<string>("Sharma Family");
  const [email, setEmail] = useState<string>("family@vayuguard.local");
  const [showOAuthGuide, setShowOAuthGuide] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isSigningOut, setIsSigningOut] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const nameInputId = useId();
  const emailInputId = useId();
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const handleGoogleUnconfiguredClick = () => {
    setErrorMessage(null);
    setShowOAuthGuide(true);
    nameInputRef.current?.focus();
  };

  const handleDemoSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    if (trimmedName.length < 2) {
      setErrorMessage("Please enter a family or user name (at least 2 characters).");
      return;
    }
    if (
      trimmedEmail.length > 0 &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)
    ) {
      setErrorMessage("Please enter a valid email address or leave email blank.");
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await signInDemoFamily({
        name: trimmedName,
        email: trimmedEmail.length > 0 ? trimmedEmail : undefined,
        redirectTo,
      });
      setStatusMessage(`Signed in as ${res.user.name}.`);
      onSignedIn(res.user);
    } catch (err) {
      setErrorMessage(
        getErrorMessage(err, "Unable to start demo family session."),
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    setIsSigningOut(true);
    setErrorMessage(null);
    try {
      await signOutSession();
      onSignedOut();
    } catch (err) {
      setErrorMessage(getErrorMessage(err, "Unable to sign out right now."));
    } finally {
      setIsSigningOut(false);
    }
  };

  if (isLoadingSession && !session) {
    return (
      <div className="atmos-modal-card atmos-muted rounded-[20px] p-5 text-sm font-medium">
        Checking session status...
      </div>
    );
  }

  if (session?.authenticated && session.user) {
    const user = session.user;
    const isGoogle = user.provider === "google";
    return (
      <div className="atmos-modal-card rounded-[20px] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="atmos-hc-solid flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-emerald-300/45 bg-emerald-600/85 text-white">
              <UserCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="atmos-ink text-base font-extrabold">
                  {user.name}
                </span>
                <span
                  className={`vg-badge atmos-hc-solid inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                    isGoogle
                      ? "border-sky-300/45 bg-sky-950/75 text-white"
                      : "border-emerald-300/45 bg-emerald-950/75 text-white"
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {isGoogle ? "Google Verified" : "Demo Family"}
                </span>
              </div>
              {user.email && (
                <p className="atmos-muted mt-0.5 font-mono text-xs">
                  {user.email}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={isSigningOut}
            onClick={() => void handleSignOut()}
            className="atmos-pill px-3 py-2 text-xs disabled:opacity-60"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            {isSigningOut ? "Signing Out..." : "Sign Out"}
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Link
            href={redirectTo}
            onClick={onCloseModal}
            className="atmos-primary-btn px-4 py-2.5 text-sm"
          >
            Open Live Workspace
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    );
  }

  const googleMark = (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.64v3.02h3.88c2.27-2.09 3.54-5.17 3.54-8.9Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.88-3.02c-1.07.72-2.45 1.15-4.05 1.15-3.12 0-5.77-2.11-6.72-4.96H1.28v3.11A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.26A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.26V6.63H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.37l4-3.11Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.78c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.63l4 3.11C6.23 6.89 8.88 4.78 12 4.78Z"
      />
    </svg>
  );

  const googleBtnClass =
    "atmos-secondary-btn inline-flex items-center justify-center gap-2.5 rounded-full border border-slate-300/90 bg-white px-4 py-2.5 text-sm font-bold text-slate-900 shadow-sm transition hover:bg-sky-50";

  return (
    <div className="space-y-4">
      {/* Primary Google OAuth action */}
      <div className="flex flex-wrap items-center gap-3">
        {session?.googleOAuthConfigured ? (
          <a
            href={`/api/auth/google?redirectTo=${encodeURIComponent(redirectTo)}`}
            className={googleBtnClass}
          >
            {googleMark}
            Continue with Google
          </a>
        ) : (
          <button
            type="button"
            onClick={handleGoogleUnconfiguredClick}
            className={googleBtnClass}
          >
            {googleMark}
            Continue with Google
          </button>
        )}
      </div>

      {/* Honest Google OAuth setup guidance when local env has no OAuth keys */}
      {showOAuthGuide && !session?.googleOAuthConfigured && (
        <div
          role="status"
          className="atmos-modal-card rounded-2xl border-sky-300/45 p-3.5 text-xs font-medium"
        >
          <div className="flex items-start gap-2">
            <Info className="atmos-ink mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="atmos-ink font-bold">
                Google OAuth Client ID is not configured in this local environment.
              </p>
              <p className="atmos-muted mt-1">
                Add <code className="font-mono font-bold">GOOGLE_CLIENT_ID</code> and{" "}
                <code className="font-mono font-bold">GOOGLE_CLIENT_SECRET</code> in{" "}
                <code className="font-mono font-bold">.env.local</code> to activate live
                Google OAuth 2.0 + PKCE, or use the guided{" "}
                <strong>Demo Family</strong> sign-in form below to create a persistent
                HMAC-signed session right now.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Guided Demo Family Sign-In Form */}
      <form
        onSubmit={(e) => void handleDemoSubmit(e)}
        aria-label="Sign in as Demo Family"
        className="atmos-modal-card rounded-[20px] p-4 sm:p-5"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <span className="atmos-ink inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Guided Demo Family Session
          </span>
          <span className="atmos-muted text-xs font-medium">
            Signed HttpOnly cookie · SQLite backed
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor={nameInputId}
              className="atmos-ink mb-1.5 block text-xs font-bold"
            >
              Family or Name
            </label>
            <input
              ref={nameInputRef}
              id={nameInputId}
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Sharma Family"
              className="atmos-input w-full rounded-xl px-3.5 py-2 text-sm font-medium"
            />
          </div>
          <div>
            <label
              htmlFor={emailInputId}
              className="atmos-ink mb-1.5 block text-xs font-bold"
            >
              Email (optional)
            </label>
            <input
              id={emailInputId}
              type="email"
              maxLength={160}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="family@example.com"
              className="atmos-input w-full rounded-xl px-3.5 py-2 text-sm font-medium"
            />
          </div>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="atmos-hc-alert mt-3 flex items-center gap-2 rounded-xl border border-rose-300/60 bg-rose-950/90 px-3 py-2 text-xs font-bold text-white"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        {statusMessage && (
          <div
            role="status"
            className="atmos-hc-solid mt-3 flex items-center gap-2 rounded-xl border border-emerald-300/60 bg-emerald-950/90 px-3 py-2 text-xs font-bold text-white"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{statusMessage}</span>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          {onCloseModal && (
            <button
              type="button"
              onClick={onCloseModal}
              className="atmos-pill px-4 py-2 text-xs"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={isSubmitting}
            className="atmos-primary-btn px-4 py-2 text-sm disabled:opacity-60"
          >
            <UserCheck className="h-4 w-4" aria-hidden="true" />
            {isSubmitting ? "Signing In..." : "Sign in as Demo Family"}
          </button>
        </div>
      </form>
    </div>
  );
}

interface AuthModalProps {
  open: boolean;
  session: SessionStatusResponse | null;
  redirectTo?: string;
  onClose: () => void;
  onSignedIn: (user: UserSession) => void;
  onSignedOut: () => void;
}

/**
 * Accessible One UI frosted-glass modal dialog wrapper around `AuthOnboardingPanel`.
 */
export function AuthModal({
  open,
  session,
  redirectTo = "/dashboard",
  onClose,
  onSignedIn,
  onSignedOut,
}: AuthModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef<boolean>(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      const focusTimer = window.setTimeout(() => {
        closeButtonRef.current?.focus();
      }, 20);
      wasOpenRef.current = true;
      return () => window.clearTimeout(focusTimer);
    }
    if (!open && wasOpenRef.current) {
      previousFocusRef.current?.focus();
      previousFocusRef.current = null;
      wasOpenRef.current = false;
    }
    return undefined;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
        return;
      }
      if (event.key === "Tab" && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (focusable.length === 0) return;
        const first = focusable[0]!;
        const last = focusable[focusable.length - 1]!;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-md"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="atmos-modal-card w-full max-w-xl p-5 sm:p-6"
      >
        <div className="atmos-divider mb-4 flex items-start justify-between gap-3 border-b pb-3">
          <div>
            <h2
              id={titleId}
              className="atmos-ink text-lg font-extrabold sm:text-xl"
            >
              Sign in to VayuGuard
            </h2>
            <p className="atmos-muted mt-0.5 text-xs sm:text-sm">
              Connect Google or start a Demo Family session to persist household action tracking.
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="atmos-pill p-1.5"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <AuthOnboardingPanel
          session={session}
          redirectTo={redirectTo}
          onSignedIn={(user) => {
            onSignedIn(user);
            onClose();
          }}
          onSignedOut={onSignedOut}
          onCloseModal={onClose}
        />
      </div>
    </div>
  );
}
