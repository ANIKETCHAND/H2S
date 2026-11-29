"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Cpu,
  MessageSquare,
  Send,
  Sparkles,
} from "lucide-react";
import { APP_CONFIG } from "@/config/app.config";
import type {
  AirQualityReport,
  ChatMessageRecord,
  HouseholdProfile,
  PromptTelemetry,
} from "@/types/contracts";
import { formatCountLabel, formatObservedTime, getAiModeBadge } from "@/utils";

interface SmogCopilotChatProps {
  profile: HouseholdProfile | null;
  report: AirQualityReport | null;
  messages: ChatMessageRecord[];
  followUps: string[];
  lastTelemetry: PromptTelemetry | null;
  isSending: boolean;
  errorMessage: string | null;
  onSendMessage: (message: string) => Promise<void>;
}

export function SmogCopilotChat({
  profile,
  report,
  messages,
  followUps,
  lastTelemetry,
  isSending,
  errorMessage,
  onSendMessage,
}: SmogCopilotChatProps) {
  const [input, setInput] = useState<string>("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [showChatTelemetry, setShowChatTelemetry] = useState<boolean>(false);
  const threadRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = threadRef.current;
    if (!container || messages.length === 0) return;
    container.scrollTop = container.scrollHeight;
  }, [messages.length, isSending]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) {
      setValidationError("Please type a question before sending to VayuGuard.");
      return;
    }
    setValidationError(null);
    setInput("");
    await onSendMessage(trimmed);
  };

  const handleQuickPrompt = async (promptText: string) => {
    setValidationError(null);
    await onSendMessage(promptText);
  };

  const activeError = validationError ?? errorMessage;
  const activeSuggestions =
    followUps.length > 0 ? followUps : APP_CONFIG.starterChatQuestions;

  return (
    <section
      id="copilot-chat-section"
      aria-labelledby="copilot-chat-heading"
      className="atmos-card scroll-mt-16 p-5 sm:p-7"
    >
      <div className="atmos-divider flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div>
          <h2
            id="copilot-chat-heading"
            className="atmos-ink flex items-center gap-2 text-lg font-extrabold tracking-tight sm:text-xl"
          >
            <MessageSquare className="h-5 w-5 shrink-0" aria-hidden="true" />
            VayuGuard GenAI Assistant
          </h2>
          <p className="atmos-muted mt-1 text-xs font-medium sm:text-sm">
            {profile
              ? `${profile.city}, ${profile.country} (${formatCountLabel(profile.members.length, "member")})`
              : "Active household"}
            {report && profile && report.city.toLowerCase() === profile.city.toLowerCase()
              ? ` · AQI ${report.aqi}`
              : ""}
          </p>
        </div>

        {lastTelemetry && (
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`vg-badge atmos-hc-solid inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold text-white ${
                lastTelemetry.aiMode === "gemini-live"
                  ? "border-emerald-300/55 bg-emerald-950/75"
                  : "border-white/30 bg-white/12"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {getAiModeBadge(lastTelemetry.aiMode).label} ·{" "}
              {Math.round(lastTelemetry.latencyMs)} ms
            </span>
            <button
              type="button"
              aria-expanded={showChatTelemetry}
              onClick={() => setShowChatTelemetry((prev) => !prev)}
              className="atmos-secondary-btn px-3 py-1.5 text-xs"
            >
              <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
              Telemetry
              {showChatTelemetry ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        )}
      </div>

      {showChatTelemetry && lastTelemetry && (
        <div className="vg-terminal mt-3 rounded-2xl border border-white/20 bg-slate-950/85 p-3.5 text-xs text-slate-100 backdrop-blur-md">
          <div className="flex flex-wrap gap-4 font-mono">
            <span>Model: {lastTelemetry.model}</span>
            <span>Mode: {lastTelemetry.aiMode}</span>
            <span>Latency: {Math.round(lastTelemetry.latencyMs)} ms</span>
          </div>
          <p className="mt-1.5 font-mono text-sky-200">
            Digest: {lastTelemetry.contextDigest}
          </p>
        </div>
      )}

      {/* Starter & Follow-up Question Chips */}
      <div className="mt-4 flex flex-wrap gap-2">
        {activeSuggestions.map((question) => (
          <button
            key={question}
            type="button"
            disabled={isSending || !profile}
            onClick={() => void handleQuickPrompt(question)}
            className="atmos-secondary-btn max-w-full rounded-full px-3.5 py-2 text-left text-xs font-semibold whitespace-normal disabled:opacity-60"
          >
            {question}
          </button>
        ))}
      </div>

      {/* Live Conversation Thread */}
      <div
        ref={threadRef}
        role="region"
        tabIndex={0}
        aria-live="polite"
        aria-relevant="additions"
        aria-label="Conversation history with VayuGuard Assistant"
        className="atmos-card-soft mt-4 max-h-96 space-y-3 overflow-y-auto p-4"
      >
        {messages.length === 0 ? (
          <p className="atmos-muted text-sm">
            Ask about ventilation windows, indoor filtration, masks, or member safety.
          </p>
        ) : (
          messages.map((msg) => {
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
                  className={`max-w-3xl rounded-2xl px-4 py-3 text-sm ${
                    isAssistant
                      ? "atmos-card-soft"
                      : "atmos-hc-solid border border-white bg-white/95 text-slate-900 shadow-sm"
                  }`}
                >
                  <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
                    <span className={`font-extrabold ${isAssistant ? "atmos-ink" : "text-slate-900"}`}>
                      {isAssistant ? "VayuGuard Assistant" : "You"}
                    </span>
                    <span
                      className={isAssistant ? "atmos-muted" : "text-slate-700"}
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
                  <p className={`whitespace-pre-line leading-relaxed ${isAssistant ? "atmos-ink" : "text-slate-900"}`}>
                    {msg.content}
                  </p>
                  {isAssistant && msg.citedMetricDigest && (
                    <div className="atmos-hc-solid mt-2.5 rounded-xl border border-sky-300/40 bg-sky-950/65 px-3 py-2 font-mono text-[11px] font-semibold text-white">
                      Grounded metrics: {msg.citedMetricDigest}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}

        {isSending && (
          <div className="flex items-start">
            <div className="atmos-card-soft atmos-ink rounded-2xl px-4 py-2.5 text-xs font-bold">
              Checking telemetry &amp; household context...
            </div>
          </div>
        )}
      </div>

      {/* Validation or API Error Alert */}
      {activeError && (
        <div
          role="alert"
          className="atmos-hc-alert mt-3 flex items-center gap-2 rounded-2xl border border-rose-300/60 bg-rose-950/85 px-3.5 py-2.5 text-sm font-semibold text-white backdrop-blur-md"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{activeError}</span>
        </div>
      )}

      {/* Question Input Form */}
      <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-2 sm:flex-row">
        <label htmlFor="copilot-chat-input" className="sr-only">
          Ask VayuGuard Assistant a question about air quality or smog protection
        </label>
        <input
          id="copilot-chat-input"
          type="text"
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            if (validationError) setValidationError(null);
          }}
          placeholder="Ask about ventilation, masks, filtration, or family safety..."
          className="atmos-input min-w-0 flex-1 rounded-full px-4 py-2.5 text-sm font-medium"
        />
        <button
          type="submit"
          disabled={isSending || !profile}
          aria-busy={isSending}
          className="atmos-primary-btn px-5 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          {isSending ? "Thinking..." : "Ask VayuGuard"}
        </button>
      </form>
    </section>
  );
}
