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
      className="vg-card vg-bento-card scroll-mt-16 rounded-2xl border border-slate-300 bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <span className="vg-badge mb-1.5 inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-50 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-800">
            Grounded Household Q&amp;A
          </span>
          <h2
            id="copilot-chat-heading"
            className="flex items-center gap-2 text-lg font-extrabold text-slate-900 sm:text-xl"
          >
            <MessageSquare className="h-5 w-5 text-[#0B4F9C]" aria-hidden="true" />
            VayuGuard GenAI Assistant
          </h2>
          <p className="vg-muted-text mt-1 text-xs text-slate-700 sm:text-sm">
            Grounded conversational Q&amp;A tailored to{" "}
            {profile
              ? `${profile.city}, ${profile.country} (${formatCountLabel(profile.members.length, "member")})`
              : "your active household profile"}
            {report && profile && report.city.toLowerCase() === profile.city.toLowerCase()
              ? ` · Live AQI ${report.aqi}`
              : ""}
            .
          </p>
        </div>

        {lastTelemetry && (
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`vg-badge inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                getAiModeBadge(lastTelemetry.aiMode).classes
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
              className="vg-secondary-btn inline-flex items-center gap-1 rounded-lg border border-slate-400 bg-white px-2.5 py-1 text-xs font-bold text-slate-900 hover:bg-slate-100"
            >
              <Cpu className="h-3.5 w-3.5 text-[#0B4F9C]" aria-hidden="true" />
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
        <div className="vg-terminal mt-3 rounded-xl border border-slate-700 bg-slate-950 p-3 text-xs text-slate-100">
          <div className="flex flex-wrap gap-4 font-mono">
            <span>Model: {lastTelemetry.model}</span>
            <span>Mode: {lastTelemetry.aiMode}</span>
            <span>Latency: {Math.round(lastTelemetry.latencyMs)} ms</span>
          </div>
          <p className="mt-1.5 font-mono text-blue-200">
            Digest: {lastTelemetry.contextDigest}
          </p>
        </div>
      )}

      {/* Starter & Follow-up Question Chips */}
      <div className="mt-4">
        <span className="vg-muted-text block text-xs font-bold text-slate-700">
          {followUps.length > 0 ? "Suggested follow-ups:" : "Quick starter questions:"}
        </span>
        <div className="mt-2 flex flex-wrap gap-2">
          {activeSuggestions.map((question) => (
            <button
              key={question}
              type="button"
              disabled={isSending || !profile}
              onClick={() => void handleQuickPrompt(question)}
              className="vg-secondary-btn rounded-full border border-slate-400 bg-slate-50 px-3 py-1.5 text-left text-xs font-semibold text-slate-900 transition hover:bg-blue-50 hover:text-[#0B4F9C] disabled:opacity-60"
            >
              {question}
            </button>
          ))}
        </div>
      </div>

      {/* Live Conversation Thread */}
      <div
        ref={threadRef}
        role="region"
        tabIndex={0}
        aria-live="polite"
        aria-relevant="additions"
        aria-label="Conversation history with VayuGuard Assistant"
        className="vg-subcard mt-4 max-h-96 space-y-3 overflow-y-auto rounded-xl border border-slate-300 bg-slate-50/70 p-4"
      >
        {messages.length === 0 ? (
          <p className="vg-muted-text text-sm text-slate-700">
            Ask a question below about ventilation timing, indoor filtration, masks, or
            how today&apos;s smog affects your family members.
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
                  className={`max-w-3xl rounded-2xl border px-4 py-3 text-sm shadow-2xs ${
                    isAssistant
                      ? "border-slate-300 bg-white text-slate-900"
                      : "border-[#0B4F9C] bg-[#0B4F9C] text-white"
                  }`}
                >
                  <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-extrabold">
                      {isAssistant ? "VayuGuard Assistant" : "You"}
                    </span>
                    <span
                      className={isAssistant ? "text-slate-600" : "text-blue-100"}
                    >
                      {formatObservedTime(msg.createdAtIso)}
                    </span>
                    {isAssistant && msg.aiMode && (
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.classes}`}
                      >
                        {badge.label}
                      </span>
                    )}
                  </div>
                  <p className="whitespace-pre-line leading-relaxed">{msg.content}</p>
                  {isAssistant && msg.citedMetricDigest && (
                    <div className="mt-2 rounded-md border border-blue-200 bg-blue-50/80 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-blue-950">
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
            <div className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700">
              Analyzing live atmospheric telemetry and household profile...
            </div>
          </div>
        )}
      </div>

      {/* Validation or API Error Alert */}
      {activeError && (
        <div
          role="alert"
          className="mt-3 flex items-center gap-2 rounded-lg border-2 border-red-700 bg-red-50 px-3 py-2 text-sm font-semibold text-red-950"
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
          placeholder="Ask about window ventilation, N95 fit, cooking exhaust, or kids/seniors..."
          className="flex-1 rounded-xl border border-slate-400 bg-white px-4 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-600"
        />
        <button
          type="submit"
          disabled={isSending || !profile}
          aria-busy={isSending}
          className="vg-primary-btn inline-flex items-center justify-center gap-2 rounded-xl bg-[#0B4F9C] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#083D7A] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          {isSending ? "Thinking..." : "Ask VayuGuard"}
        </button>
      </form>
    </section>
  );
}
