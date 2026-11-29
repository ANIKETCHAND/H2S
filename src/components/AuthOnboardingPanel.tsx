"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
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
  redirectTo?: string;
  onSignedIn: (user: UserSession) => void;
  onSignedOut: () => void;
  onCloseModal?: () => void;
}

interface FormErrorState {
  field: "name" | "email" | "form";
  message: string;
}

/**
 * Shared One UI frosted-glass authentication & onboarding panel supporting guided Demo Family sign-in.
 */
export function AuthOnboardingPanel({
  session,
  redirectTo = "/dashboard",
  onSignedIn,
  onSignedOut,
  onCloseModal,
}: AuthOnboardingPanelProps) {
  const [name, setName] = useState<string>("Sharma Family");
  const [email, setEmail] = useState<string>("family@vayuguard.local");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isSigningOut, setIsSigningOut] = useState<boolean>(false);
  const [errorState, setErrorState] = useState<FormErrorState | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const nameInputId = useId();
  const emailInputId = useId();
  const authErrorId = useId();

  const handleDemoSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    if (trimmedName.length < 2) {
      setErrorState({
        field: "name",
        message: "Please enter a family or user name (at least 2 characters).",
      });
      return;
    }
    if (
      trimmedEmail.length > 0 &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)
    ) {
      setErrorState({
        field: "email",
        message: "Please enter a valid email address or leave email blank.",
      });
      return;
    }

    setIsSubmitting(true);
    setErrorState(null);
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
      setErrorState({
        field: "form",
        message: getErrorMessage(err, "Unable to start demo family session."),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    setIsSigningOut(true);
    setErrorState(null);
    try {
      await signOutSession();
      onSignedOut();
    } catch (err) {
      setErrorState({
        field: "form",
        message: getErrorMessage(err, "Unable to sign out right now."),
      });
    } finally {
      setIsSigningOut(false);
    }
  };

  if (session?.authenticated && session.user) {
    const user = session.user;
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
                <span className="vg-badge atmos-hc-solid inline-flex items-center gap-1 rounded-full border border-emerald-300/45 bg-emerald-950/75 px-2.5 py-0.5 text-xs font-bold text-white">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Demo Family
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

  const nameInvalid = errorState?.field === "name" || errorState?.field === "form";
  const emailInvalid = errorState?.field === "email" || errorState?.field === "form";

  return (
    <div className="space-y-4">
      {/* Guided Demo Family Sign-In Form */}
      <form
        noValidate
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
              id={nameInputId}
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={name}
              aria-invalid={nameInvalid}
              aria-describedby={nameInvalid ? authErrorId : undefined}
              onChange={(e) => {
                setName(e.target.value);
                if (errorState?.field === "name") setErrorState(null);
              }}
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
              aria-invalid={emailInvalid}
              aria-describedby={emailInvalid ? authErrorId : undefined}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errorState?.field === "email") setErrorState(null);
              }}
              placeholder="family@example.com"
              className="atmos-input w-full rounded-xl px-3.5 py-2 text-sm font-medium"
            />
          </div>
        </div>

        {errorState && (
          <div
            id={authErrorId}
            role="alert"
            className="atmos-hc-alert mt-3 flex items-center gap-2 rounded-xl border border-rose-300/60 bg-rose-950/90 px-3 py-2 text-xs font-bold text-white"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorState.message}</span>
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
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (!first || !last) return;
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
              Save household profiles &amp; impact logs.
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
