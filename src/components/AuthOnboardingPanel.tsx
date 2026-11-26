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
  showGuestWorkspaceCta?: boolean;
  onSignedIn: (user: UserSession) => void;
  onSignedOut: () => void;
  onCloseModal?: () => void;
}

/**
 * Shared authentication & onboarding panel supporting Google OAuth 2.0 + PKCE
 * when configured, honest zero-key OAuth setup guidance, and Demo Family sign-in.
 */
export function AuthOnboardingPanel({
  session,
  isLoadingSession = false,
  redirectTo = "/dashboard",
  showGuestWorkspaceCta = false,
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
      <div className="vg-subcard rounded-xl border border-slate-300 bg-slate-50 p-5 text-sm font-medium text-slate-700">
        Checking session status...
      </div>
    );
  }

  if (session?.authenticated && session.user) {
    const user = session.user;
    const isGoogle = user.provider === "google";
    return (
      <div className="vg-subcard rounded-2xl border border-slate-300 bg-slate-50/80 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white">
              <UserCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-extrabold text-slate-900">
                  {user.name}
                </span>
                <span
                  className={`vg-badge inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                    isGoogle
                      ? "border-blue-700 bg-blue-50 text-blue-900"
                      : "border-emerald-700 bg-emerald-50 text-emerald-900"
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {isGoogle ? "Google Verified" : "Demo Family"}
                </span>
              </div>
              {user.email && (
                <p className="vg-muted-text mt-0.5 font-mono text-xs text-slate-700">
                  {user.email}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={isSigningOut}
            onClick={() => void handleSignOut()}
            className="vg-secondary-btn inline-flex items-center gap-1.5 rounded-lg border border-slate-400 bg-white px-3 py-2 text-xs font-bold text-slate-900 hover:bg-slate-100 disabled:opacity-60"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            {isSigningOut ? "Signing Out..." : "Sign Out"}
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Link
            href={redirectTo}
            onClick={onCloseModal}
            className="vg-primary-btn inline-flex items-center gap-2 rounded-xl bg-[#0B4F9C] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#083D7A]"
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
    "vg-secondary-btn inline-flex items-center justify-center gap-2.5 rounded-xl border-2 border-slate-400 bg-white px-4 py-2.5 text-sm font-bold text-slate-900 shadow-xs transition hover:border-[#0B4F9C] hover:bg-blue-50";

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

        {showGuestWorkspaceCta && (
          <Link
            href="/dashboard"
            className="vg-secondary-btn inline-flex items-center gap-2 rounded-xl border border-slate-400 bg-slate-50 px-4 py-2.5 text-sm font-bold text-slate-900 transition hover:bg-slate-100"
          >
            Launch Live Workspace (Guest)
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        )}
      </div>

      {/* Honest Google OAuth setup guidance when local env has no OAuth keys */}
      {showOAuthGuide && !session?.googleOAuthConfigured && (
        <div
          role="status"
          className="vg-subcard rounded-xl border border-blue-700 bg-blue-50/90 p-3.5 text-xs font-medium text-slate-900"
        >
          <div className="flex items-start gap-2">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0B4F9C]" aria-hidden="true" />
            <div>
              <p className="font-bold text-slate-900">
                Google OAuth Client ID is not configured in this local environment.
              </p>
              <p className="mt-1 text-slate-800">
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
        className="vg-subcard rounded-xl border border-slate-300 bg-slate-50/70 p-4"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-800">
            <Sparkles className="h-3.5 w-3.5 text-[#0B4F9C]" aria-hidden="true" />
            Guided Demo Family Session
          </span>
          <span className="vg-muted-text text-xs font-medium text-slate-700">
            Signed HttpOnly cookie · SQLite backed
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor={nameInputId}
              className="mb-1 block text-xs font-bold text-slate-800"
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
              className="w-full rounded-lg border border-slate-400 bg-white px-3 py-2 text-sm font-medium text-slate-900"
            />
          </div>
          <div>
            <label
              htmlFor={emailInputId}
              className="mb-1 block text-xs font-bold text-slate-800"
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
              className="w-full rounded-lg border border-slate-400 bg-white px-3 py-2 text-sm font-medium text-slate-900"
            />
          </div>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mt-3 flex items-center gap-2 rounded-lg border-2 border-red-700 bg-red-50 px-3 py-2 text-xs font-bold text-red-950"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        {statusMessage && (
          <div
            role="status"
            className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-700 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-950"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{statusMessage}</span>
          </div>
        )}

        <div className="mt-3.5 flex flex-wrap items-center justify-end gap-2">
          {onCloseModal && (
            <button
              type="button"
              onClick={onCloseModal}
              className="vg-secondary-btn rounded-lg border border-slate-400 bg-white px-3.5 py-2 text-xs font-bold text-slate-900 hover:bg-slate-100"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={isSubmitting}
            className="vg-primary-btn inline-flex items-center gap-1.5 rounded-xl bg-[#0B4F9C] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#083D7A] disabled:opacity-60"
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
 * Accessible modal dialog wrapper around `AuthOnboardingPanel` for in-workspace sign-in.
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

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="vg-card w-full max-w-xl rounded-2xl border-2 border-slate-400 bg-white p-5 shadow-2xl sm:p-6"
      >
        <div className="mb-4 flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h2
              id={titleId}
              className="text-lg font-extrabold text-slate-900 sm:text-xl"
            >
              Sign in to VayuGuard
            </h2>
            <p className="vg-muted-text mt-0.5 text-xs text-slate-700 sm:text-sm">
              Connect Google or start a Demo Family session to persist household action tracking.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-100 hover:text-slate-900"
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
