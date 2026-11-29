"use client";

import React from "react";
import { LogIn, LogOut, ShieldCheck } from "lucide-react";
import type { SessionStatusResponse } from "@/types/contracts";

interface AuthSessionControlsProps {
  session: SessionStatusResponse | null;
  showDemoTag?: boolean;
  onOpenSignIn: () => void;
  onSignOut: () => void;
}

/**
 * Shared compact header auth controls showing a fixed-width loading skeleton while
 * session status resolves, a truncated signed-in badge + Sign Out button, or Sign In.
 */
export function AuthSessionControls({
  session,
  showDemoTag = false,
  onOpenSignIn,
  onSignOut,
}: AuthSessionControlsProps) {
  if (session === null) {
    return (
      <div
        aria-hidden="true"
        className="h-8 w-[88px] shrink-0 animate-pulse rounded-full border border-white/20 bg-white/10"
      />
    );
  }

  if (session.authenticated && session.user) {
    return (
      <div className="flex shrink-0 items-center gap-1.5">
        <span className="vg-badge atmos-hc-solid inline-flex items-center gap-1.5 rounded-full border border-emerald-300/45 bg-emerald-950/60 px-2 py-1 text-xs font-bold whitespace-nowrap text-white">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="max-w-[110px] truncate" title={session.user.name}>
            {session.user.name}
          </span>
          {showDemoTag && (
            <span className="rounded-full bg-white/95 px-1.5 py-0.5 text-[10px] font-bold text-slate-900">
              Demo Family
            </span>
          )}
        </span>
        <button
          type="button"
          onClick={onSignOut}
          className="atmos-pill"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          Sign Out
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onOpenSignIn}
      className="atmos-pill shrink-0"
    >
      <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
      Sign In
    </button>
  );
}
