"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  Cpu,
  Send,
  Sparkles,
} from "lucide-react";
import { APP_CONFIG } from "@/config/app.config";
import type {
  AiMode,
  AirQualityReport,
  ChatMessageRecord,
  HouseholdProfile,
  PromptTelemetry,
} from "@/types/contracts";
import { formatCountLabel, formatObservedTime, getAiModeBadge } from "@/utils";
import { VayuGuardAssistantIcon } from "./VayuGuardAssistantIcon";

interface SmogCopilotChatProps {
  profile: HouseholdProfile | null;
  report: AirQualityReport | null;
  messages: ChatMessageRecord[];
  followUps: string[];
  lastTelemetry: PromptTelemetry | null;
  aiConfigured?: boolean | null;
  isSending: boolean;
  errorMessage: string | null;
  userName?: string | null;
  open?: boolean;
  onOpenChange?: (nextOpen: boolean) => void;
  onSendMessage: (message: string) => Promise<boolean>;
}

export function SmogCopilotChat({
  profile,
  report,
  messages,
  followUps,
  lastTelemetry,
  aiConfigured = null,
  isSending,
  errorMessage,
  userName = null,
  open,
  onOpenChange,
  onSendMessage,
}: SmogCopilotChatProps) {
  const [internalOpen, setInternalOpen] = useState<boolean>(false);
  const [input, setInput] = useState<string>("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [showChatTelemetry, setShowChatTelemetry] = useState<boolean>(false);
  const chatErrorId = useId();
  const threadRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const launcherRef = useRef<HTMLButtonElement | null>(null);
  const wasOpenRef = useRef<boolean>(false);

  const isOpen = open ?? internalOpen;
  const setIsOpen = useCallback(
    (nextOpen: boolean) => {
      if (open === undefined) {
        setInternalOpen(nextOpen);
      }
      onOpenChange?.(nextOpen);
    },
    [onOpenChange, open],
  );

  useEffect(() => {
    const container = threadRef.current;
    if (!container || !isOpen || messages.length === 0) return;
    container.scrollTop = container.scrollHeight;
  }, [isOpen, messages.length, isSending]);

  useEffect(() => {
    if (isOpen) {
      wasOpenRef.current = true;
      const focusTimer = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 40);
      return () => window.clearTimeout(focusTimer);
    }
    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      launcherRef.current?.focus();
    }
    return undefined;
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setIsOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, setIsOpen]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) {
      setValidationError("Please type a question before sending to VayuGuard.");
      return;
    }
    setValidationError(null);
    const ok = await onSendMessage(trimmed);
    if (ok) {
      setInput("");
    }
  };

  const handleQuickPrompt = async (promptText: string) => {
    setValidationError(null);
    await onSendMessage(promptText);
  };

  const activeError = validationError ?? errorMessage;
  const activeSuggestions =
    followUps.length > 0 ? followUps : APP_CONFIG.starterChatQuestions;
  const greetingSubject =
    userName?.trim() ||
    (profile ? `${profile.city} Household` : "there");

  const viewedMatchesProfile = Boolean(
    report && profile && report.city.toLowerCase() === profile.city.toLowerCase(),
  );
  const liveCitySummary = report
    ? profile
      ? viewedMatchesProfile
        ? `${report.city}, ${report.country} (${formatCountLabel(profile.members.length, "member")}) · AQI ${report.aqi}`
        : `${report.city} · AQI ${report.aqi} · ${profile.city} profile`
      : `${report.city} · AQI ${report.aqi}`
    : profile
      ? `${profile.city}, ${profile.country} (${formatCountLabel(profile.members.length, "member")})`
      : "Active household";

  const resolvedAiMode: AiMode | undefined =
    lastTelemetry?.aiMode ??
    (aiConfigured === false ? "deterministic-fallback" : undefined);
  const showGreenDot = resolvedAiMode !== "deterministic-fallback";
  const headerBadgeLabel = resolvedAiMode
    ? getAiModeBadge(resolvedAiMode).label
    : "Gemini";
  const isFallbackMode = resolvedAiMode === "deterministic-fallback";

  return (
    <aside
      id="copilot-chat-section"
      aria-label="VayuGuard AI Assistant"
      className="fixed bottom-4 right-4 z-40 sm:bottom-5 sm:right-5"
    >
      {!isOpen ? (
        <button
          ref={launcherRef}
          type="button"
          onClick={() => setIsOpen(true)}
          aria-expanded={false}
          aria-controls="copilot-chat-drawer"
          aria-label="Open VayuGuard AI Assistant"
          title="Open VayuGuard AI Assistant"
          className="atmos-modal-card group relative flex h-14 w-14 items-center justify-center rounded-full border border-white/30 p-2 shadow-[0_18px_42px_rgba(5,20,40,0.46)] transition-transform duration-200 hover:scale-105"
        >
          <VayuGuardAssistantIcon
            size={40}
            showStatusDot={showGreenDot}
            className="shrink-0 transition-transform duration-200 group-hover:-translate-y-0.5"
          />
        </button>
      ) : (
        <div
          id="copilot-chat-drawer"
          role="region"
          aria-labelledby="copilot-chat-heading"
          className="atmos-modal-card flex h-[min(560px,calc(100svh-9.25rem))] w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-[26px] border border-white/25 shadow-[0_24px_64px_rgba(4,16,32,0.58)] sm:w-[400px] md:w-[420px]"
        >
          {/* Floating Popover Header */}
          <div className="atmos-divider shrink-0 border-b px-4 py-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <VayuGuardAssistantIcon
                  size={30}
                  showStatusDot={showGreenDot}
                  className="shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <h2
                    id="copilot-chat-heading"
                    className="atmos-ink truncate text-sm font-extrabold tracking-tight sm:text-base"
                  >
                    VayuGuard Assistant
                  </h2>
                  <p className="atmos-muted truncate text-[11px] font-medium">
                    {liveCitySummary}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-expanded={true}
                aria-label="Minimize VayuGuard AI Assistant"
                title="Minimize"
                className="atmos-pill shrink-0 px-2.5 py-1.5"
              >
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
              <span
                className={`vg-badge atmos-hc-solid inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold text-white ${
                  isFallbackMode
                    ? "border-amber-300/55 bg-amber-950/75"
                    : "border-sky-300/45 bg-sky-950/75"
                }`}
              >
                <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                {headerBadgeLabel}
              </span>

              {lastTelemetry && (
                <button
                  type="button"
                  aria-expanded={showChatTelemetry}
                  onClick={() => setShowChatTelemetry((prev) => !prev)}
                  className="atmos-secondary-btn px-2.5 py-1 text-[11px]"
                >
                  <Cpu className="h-3 w-3" aria-hidden="true" />
                  Telemetry
                </button>
              )}
            </div>
          </div>

          {showChatTelemetry && lastTelemetry && (
            <div className="vg-terminal atmos-divider shrink-0 border-b bg-slate-950/90 px-4 py-2.5 text-[11px] text-slate-100">
              <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono">
                <span>Model: {lastTelemetry.model}</span>
                <span>Mode: {lastTelemetry.aiMode}</span>
                <span>Latency: {Math.round(lastTelemetry.latencyMs)} ms</span>
              </div>
              <p className="mt-1 font-mono text-sky-200">
                Digest: {lastTelemetry.contextDigest}
              </p>
            </div>
          )}

          {/* Conversation Body or Echo-Style Welcome State */}
          <div
            ref={threadRef}
            role="region"
            tabIndex={0}
            aria-live="polite"
            aria-relevant="additions"
            aria-label="Conversation history with VayuGuard Assistant"
            className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3.5"
          >
            {messages.length === 0 ? (
              <div className="atmos-card-soft space-y-3 rounded-2xl p-4">
                <div className="flex items-center gap-3">
                  <VayuGuardAssistantIcon
                    size={34}
                    showStatusDot={showGreenDot}
                    className="shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="atmos-ink text-base font-extrabold tracking-tight">
                      Hello, {greetingSubject}!
                    </p>
                    <p className="atmos-muted text-xs font-medium">
                      {isFallbackMode
                        ? "Vayu · Deterministic safety fallback"
                        : "Vayu · Gemini AI copilot"}
                    </p>
                  </div>
                </div>

                <div className="atmos-divider border-t pt-3">
                  <div className="flex flex-wrap gap-1.5">
                    {activeSuggestions.map((question) => (
                      <button
                        key={question}
                        type="button"
                        disabled={isSending || !profile}
                        onClick={() => void handleQuickPrompt(question)}
                        className="atmos-secondary-btn max-w-full rounded-xl px-2.5 py-1.5 text-left text-[11px] font-semibold whitespace-normal disabled:opacity-60"
                      >
                        {question}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <>
                {messages.map((msg) => {
                  const isAssistant = msg.role === "assistant";
                  const badge = getAiModeBadge(msg.aiMode);
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        isAssistant ? "items-start" : "items-end"
                      }`}
                    >
                      <div
                        className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm ${
                          isAssistant
                            ? "atmos-card-soft"
                            : "atmos-hc-solid border border-white bg-white/95 text-slate-900 shadow-sm"
                        }`}
                      >
                        <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span
                            className={`font-extrabold ${
                              isAssistant ? "atmos-ink" : "text-slate-900"
                            }`}
                          >
                            {isAssistant ? "VayuGuard Assistant" : "You"}
                          </span>
                          <span
                            className={
                              isAssistant ? "atmos-muted" : "text-slate-700"
                            }
                          >
                            {formatObservedTime(msg.createdAtIso)}
                          </span>
                          {isAssistant && msg.aiMode && (
                            <span
                              className={`vg-badge atmos-hc-solid rounded-full border px-2 py-0.5 text-[10px] font-bold text-white ${
                                msg.aiMode === "gemini-live"
                                  ? "border-emerald-300/55 bg-emerald-950/75"
                                  : "border-white/30 bg-white/12"
                              }`}
                            >
                              {badge.label}
                            </span>
                          )}
                        </div>
                        <p
                          className={`whitespace-pre-line leading-relaxed ${
                            isAssistant ? "atmos-ink" : "text-slate-900"
                          }`}
                        >
                          {msg.content}
                        </p>
                        {isAssistant && msg.citedMetricDigest && (
                          <div className="atmos-hc-solid mt-2 rounded-xl border border-sky-300/40 bg-sky-950/65 px-2.5 py-1.5 font-mono text-[10px] font-semibold text-white">
                            Grounded metrics: {msg.citedMetricDigest}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {isSending && (
                  <div className="flex items-start">
                    <div className="atmos-card-soft atmos-ink rounded-2xl px-3.5 py-2 text-xs font-bold">
                      Checking telemetry &amp; household context...
                    </div>
                  </div>
                )}

                {activeSuggestions.length > 0 && !isSending && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {activeSuggestions.map((question) => (
                      <button
                        key={question}
                        type="button"
                        disabled={isSending || !profile}
                        onClick={() => void handleQuickPrompt(question)}
                        className="atmos-secondary-btn max-w-full rounded-full px-2.5 py-1 text-left text-[11px] font-semibold whitespace-normal disabled:opacity-60"
                      >
                        {question}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Docked Bottom Composer */}
          <div className="atmos-divider shrink-0 border-t px-3.5 py-3">
            {activeError && (
              <div
                id={chatErrorId}
                role="alert"
                className="atmos-hc-alert mb-2 flex items-center gap-2 rounded-xl border border-rose-300/60 bg-rose-950/85 px-3 py-2 text-xs font-semibold text-white"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{activeError}</span>
              </div>
            )}

            <form
              onSubmit={handleSubmit}
              className="atmos-card-soft flex items-center gap-2 rounded-2xl p-1.5 pl-3"
            >
              <label htmlFor="copilot-chat-input" className="sr-only">
                Ask VayuGuard Assistant a question about air quality or smog protection
              </label>
              <input
                ref={inputRef}
                id="copilot-chat-input"
                type="text"
                value={input}
                aria-invalid={Boolean(activeError)}
                aria-describedby={activeError ? chatErrorId : undefined}
                onChange={(e) => {
                  setInput(e.target.value);
                  if (validationError) setValidationError(null);
                }}
                placeholder={`Ask Vayu about ${report?.city ?? profile?.city ?? "air quality"}...`}
                className="atmos-palette-input atmos-ink min-w-0 flex-1 rounded-xl border-0 bg-transparent px-2 py-2 text-xs font-medium sm:text-sm"
              />
              <button
                type="submit"
                disabled={isSending || !profile}
                aria-busy={isSending}
                className="atmos-primary-btn shrink-0 rounded-xl px-3 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                {isSending ? "Thinking..." : "Ask VayuGuard"}
              </button>
            </form>
          </div>
        </div>
      )}
    </aside>
  );
}
