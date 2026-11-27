"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowRight,
  Compass,
  Contrast,
  Eye,
  LocateFixed,
  MapPin,
  MessageSquare,
  Search,
  Sliders,
  Sparkles,
  Sun,
  Users,
  Wind,
  X,
} from "lucide-react";
import type { AqiStandard } from "@/types/contracts";

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (nextOpen: boolean) => void;
  currentCity: string;
  standard: AqiStandard;
  highContrast: boolean;
  seniorMode: boolean;
  canGeneratePlan: boolean;
  onSelectCity: (city: string) => void;
  onUseCurrentLocation: () => void;
  onChangeStandard: (standard: AqiStandard) => void;
  onGeneratePlan: () => void;
  onToggleHighContrast: () => void;
  onToggleSeniorMode: () => void;
}

interface PaletteCommandItem {
  id: string;
  group: "Sections" | "Cities" | "Controls";
  label: string;
  subtitle: string;
  keywords: string;
  badge?: string;
  disabled?: boolean;
  icon: "air" | "forecast" | "sun" | "radar" | "users" | "sparkles" | "sliders" | "chat" | "city" | "locate" | "contrast" | "senior";
  onSelect: () => void;
}

const PALETTE_CITIES: readonly string[] = [
  "New Delhi",
  "Bengaluru",
  "London",
  "Los Angeles",
  "Salt Lake City",
  "Beijing",
];

function scrollToDashboardSection(sectionId: string): void {
  if (typeof document === "undefined") return;
  const target = document.getElementById(sectionId);
  if (!target) return;
  const prefersReduced =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({
    behavior: prefersReduced ? "auto" : "smooth",
    block: "start",
  });
}

function CommandIcon({ kind }: { kind: PaletteCommandItem["icon"] }) {
  const cls = "h-4 w-4 shrink-0 text-[#0B4F9C]";
  switch (kind) {
    case "air":
      return <Wind className={cls} aria-hidden="true" />;
    case "forecast":
      return <Activity className={cls} aria-hidden="true" />;
    case "sun":
      return <Sun className={cls} aria-hidden="true" />;
    case "radar":
      return <Compass className={cls} aria-hidden="true" />;
    case "users":
      return <Users className={cls} aria-hidden="true" />;
    case "sparkles":
      return <Sparkles className={cls} aria-hidden="true" />;
    case "sliders":
      return <Sliders className={cls} aria-hidden="true" />;
    case "chat":
      return <MessageSquare className={cls} aria-hidden="true" />;
    case "city":
      return <MapPin className={cls} aria-hidden="true" />;
    case "locate":
      return <LocateFixed className={cls} aria-hidden="true" />;
    case "contrast":
      return <Contrast className={cls} aria-hidden="true" />;
    case "senior":
      return <Eye className={cls} aria-hidden="true" />;
  }
}

interface PaletteDialogBodyProps extends Omit<CommandPaletteProps, "open" | "onOpenChange"> {
  onClose: () => void;
}

function PaletteDialogBody({
  currentCity,
  standard,
  highContrast,
  seniorMode,
  canGeneratePlan,
  onSelectCity,
  onUseCurrentLocation,
  onChangeStandard,
  onGeneratePlan,
  onToggleHighContrast,
  onToggleSeniorMode,
  onClose,
}: PaletteDialogBodyProps) {
  const [query, setQuery] = useState<string>("");
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const searchInputId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const allItems = useMemo<PaletteCommandItem[]>(() => {
    const sections: PaletteCommandItem[] = [
      {
        id: "sec-aq",
        group: "Sections",
        label: "Air Quality, Pollutants & Conditions",
        subtitle: "Jump to AQI gauge, 6 pollutants & live comfort metrics",
        keywords: "section aqi pollutants air quality banner comfort",
        badge: "Section",
        icon: "air",
        onSelect: () => {
          onClose();
          scrollToDashboardSection("aq-banner-section");
        },
      },
      {
        id: "sec-forecast",
        group: "Sections",
        label: "2h Washout, Day/Night & 10-Day Forecast",
        subtitle: "Jump to 15-min precipitation cast, sub-day & 10-day accordion",
        keywords: "section forecast washout minutecast day night 10 day",
        badge: "Section",
        icon: "forecast",
        onSelect: () => {
          onClose();
          scrollToDashboardSection("extended-forecast-section");
        },
      },
      {
        id: "sec-astro",
        group: "Sections",
        label: "Sun, Moon & Health Risk Matrix",
        subtitle: "Jump to solar arc, lunar phase & 8 health/activity indices",
        keywords: "section sun moon astronomy asthma sinus dust running cycling pollen",
        badge: "Section",
        icon: "sun",
        onSelect: () => {
          onClose();
          scrollToDashboardSection("astronomy-health-section");
        },
      },
      {
        id: "sec-radar",
        group: "Sections",
        label: "Interactive Smog & Weather Radar Map",
        subtitle: "Jump to RainViewer radar, wind vectors, clouds & temp layers",
        keywords: "section radar map precipitation clouds temperature wind plume",
        badge: "Section",
        icon: "radar",
        onSelect: () => {
          onClose();
          scrollToDashboardSection("radar-map-section");
        },
      },
      {
        id: "sec-profiles",
        group: "Sections",
        label: "Family Household Profiles",
        subtitle: "Jump to household members, stove, filtration & commute config",
        keywords: "section family profile household members stove",
        badge: "Section",
        icon: "users",
        onSelect: () => {
          onClose();
          scrollToDashboardSection("family-profile-section");
        },
      },
      {
        id: "sec-plan",
        group: "Sections",
        label: "GenAI Smog Action Plan",
        subtitle: "Jump to personalized routine, IAQ hacks & RWA bulletin",
        keywords: "section action plan gemini routine hacks advisory",
        badge: "Section",
        icon: "sparkles",
        onSelect: () => {
          onClose();
          scrollToDashboardSection("smog-plan-section");
        },
      },
      {
        id: "sec-sim",
        group: "Sections",
        label: "Direct Impact Simulator & Tracker",
        subtitle: "Jump to HEPA, Corsi-Rosenthal, N95 dose & SQLite action log",
        keywords: "section simulator impact dose tracker sqlite",
        badge: "Section",
        icon: "sliders",
        onSelect: () => {
          onClose();
          scrollToDashboardSection("impact-simulator-section");
        },
      },
      {
        id: "sec-chat",
        group: "Sections",
        label: "VayuGuard GenAI Assistant",
        subtitle: "Jump to grounded household air-quality chat copilot",
        keywords: "section assistant chat copilot question",
        badge: "Section",
        icon: "chat",
        onSelect: () => {
          onClose();
          scrollToDashboardSection("copilot-chat-section");
        },
      },
    ];

    const cities: PaletteCommandItem[] = PALETTE_CITIES.map((city) => {
      const isActive = currentCity.trim().toLowerCase() === city.toLowerCase();
      return {
        id: `city-${city.toLowerCase().replace(/\s+/g, "-")}`,
        group: "Cities",
        label: `Switch city to ${city}`,
        subtitle: isActive
          ? "Currently loaded station"
          : `Load live air quality, radar & 10-day outlook for ${city}`,
        keywords: `city switch load ${city.toLowerCase()}`,
        badge: isActive ? "Active" : "City",
        icon: "city",
        onSelect: () => {
          onSelectCity(city);
          onClose();
        },
      };
    });

    const nextStandard: AqiStandard =
      standard === "US_EPA" ? "INDIA_CPCB" : "US_EPA";
    const nextStandardLabel =
      nextStandard === "US_EPA" ? "US EPA 2024" : "India CPCB NAQI";

    const controls: PaletteCommandItem[] = [
      {
        id: "ctrl-standard",
        group: "Controls",
        label: `Toggle AQI Standard -> ${nextStandardLabel}`,
        subtitle: `Currently using ${
          standard === "US_EPA" ? "US EPA 2024" : "India CPCB NAQI"
        }`,
        keywords: "aqi standard us epa india cpcb naqi toggle switch",
        badge: standard === "US_EPA" ? "US EPA" : "CPCB",
        icon: "air",
        onSelect: () => {
          onChangeStandard(nextStandard);
          onClose();
        },
      },
      {
        id: "ctrl-generate-plan",
        group: "Controls",
        label: "Run Generate Smog Action Plan",
        subtitle: canGeneratePlan
          ? "Synthesize a personalized Gemini smog plan for the active household"
          : "Waiting for live city data and household profile to finish loading",
        keywords: "generate smog action plan gemini run ai",
        badge: "GenAI",
        disabled: !canGeneratePlan,
        icon: "sparkles",
        onSelect: () => {
          if (!canGeneratePlan) return;
          onClose();
          scrollToDashboardSection("smog-plan-section");
          onGeneratePlan();
        },
      },
      {
        id: "ctrl-locate",
        group: "Controls",
        label: "Use Current Browser Location",
        subtitle: "Sample live AQI and meteorology at your device coordinates",
        keywords: "gps geolocation coordinates current location",
        badge: "GPS",
        icon: "locate",
        onSelect: () => {
          onUseCurrentLocation();
          onClose();
        },
      },
      {
        id: "ctrl-contrast",
        group: "Controls",
        label: `${highContrast ? "Disable" : "Enable"} High-Contrast Mode`,
        subtitle: "Switch WCAG AAA monochrome high-contrast surface styling",
        keywords: "accessibility high contrast theme aaa",
        badge: highContrast ? "On" : "Off",
        icon: "contrast",
        onSelect: () => {
          onToggleHighContrast();
          onClose();
        },
      },
      {
        id: "ctrl-senior",
        group: "Controls",
        label: `${seniorMode ? "Disable" : "Enable"} Simple Senior Mode`,
        subtitle: "Toggle larger 18px+ typography, 48px+ touch targets & plain summaries",
        keywords: "accessibility senior mode large text simple",
        badge: seniorMode ? "On" : "Off",
        icon: "senior",
        onSelect: () => {
          onToggleSeniorMode();
          onClose();
        },
      },
    ];

    return [...sections, ...cities, ...controls];
  }, [
    canGeneratePlan,
    currentCity,
    highContrast,
    onChangeStandard,
    onClose,
    onGeneratePlan,
    onSelectCity,
    onToggleHighContrast,
    onToggleSeniorMode,
    onUseCurrentLocation,
    seniorMode,
    standard,
  ]);

  const filteredItems = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return allItems;
    return allItems.filter(
      (item) =>
        item.label.toLowerCase().includes(trimmed) ||
        item.subtitle.toLowerCase().includes(trimmed) ||
        item.keywords.toLowerCase().includes(trimmed) ||
        item.group.toLowerCase().includes(trimmed),
    );
  }, [allItems, query]);

  const safeActiveIndex =
    filteredItems.length > 0
      ? Math.min(activeIndex, filteredItems.length - 1)
      : 0;

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (filteredItems.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % filteredItems.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex(
        (prev) => (prev - 1 + filteredItems.length) % filteredItems.length,
      );
    } else if (event.key === "Home") {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setActiveIndex(filteredItems.length - 1);
    } else if (event.key === "Enter") {
      const target = filteredItems[safeActiveIndex];
      if (target && !target.disabled) {
        event.preventDefault();
        target.onSelect();
      }
    }
  };

  const groups: Array<PaletteCommandItem["group"]> = [
    "Sections",
    "Cities",
    "Controls",
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 p-4 pt-12 backdrop-blur-xs sm:pt-20"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Quick command palette"
        onKeyDown={handleKeyDown}
        className="vg-card w-full max-w-2xl overflow-hidden rounded-2xl border-2 border-slate-400 bg-white shadow-2xl"
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-2.5 border-b border-slate-200 px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-[#0B4F9C]" aria-hidden="true" />
          <label htmlFor={searchInputId} className="sr-only">
            Filter workspace sections, cities, and commands
          </label>
          <input
            ref={inputRef}
            id={searchInputId}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Jump to section, switch city, toggle EPA/CPCB, or generate plan..."
            className="w-full border-0 bg-transparent text-sm font-medium text-slate-900 placeholder:text-slate-600 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Esc — Close command palette"
            className="vg-secondary-btn inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 text-xs font-bold text-slate-900 hover:bg-slate-100"
          >
            <span aria-hidden="true" className="font-mono text-[11px]">
              Esc
            </span>
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Filtered Command List */}
        <div
          role="region"
          tabIndex={0}
          aria-label="Available quick commands"
          className="max-h-[60vh] overflow-y-auto p-3"
        >
          {filteredItems.length === 0 ? (
            <p className="vg-muted-text px-3 py-6 text-center text-sm font-medium text-slate-700">
              No matching command or city for &ldquo;{query}&rdquo;.
            </p>
          ) : (
            <div className="space-y-4">
              {groups.map((groupName) => {
                const groupItems = filteredItems.filter(
                  (item) => item.group === groupName,
                );
                if (groupItems.length === 0) return null;
                return (
                  <div key={groupName}>
                    <div className="vg-muted-text px-2.5 pb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
                      {groupName}
                    </div>
                    <div className="space-y-1">
                      {groupItems.map((item) => {
                        const globalIndex = filteredItems.findIndex(
                          (entry) => entry.id === item.id,
                        );
                        const isHighlighted = globalIndex === safeActiveIndex;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            disabled={item.disabled}
                            onMouseEnter={() => setActiveIndex(globalIndex)}
                            onClick={item.onSelect}
                            className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition ${
                              isHighlighted
                                ? "border-[#0B4F9C] bg-blue-50/90 text-slate-950"
                                : "border-transparent bg-white text-slate-900 hover:border-slate-300 hover:bg-slate-50"
                            } disabled:cursor-not-allowed disabled:opacity-50`}
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white">
                                <CommandIcon kind={item.icon} />
                              </span>
                              <div className="min-w-0">
                                <div className="truncate text-sm font-bold text-slate-900">
                                  {item.label}
                                </div>
                                <div className="vg-muted-text truncate text-xs text-slate-700">
                                  {item.subtitle}
                                </div>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              {item.badge && (
                                <span className="vg-badge rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-extrabold text-slate-800">
                                  {item.badge}
                                </span>
                              )}
                              <ArrowRight
                                className="h-3.5 w-3.5 text-slate-600"
                                aria-hidden="true"
                              />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Keyboard Navigation Legend */}
        <div className="vg-subcard flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2 text-[11px] font-semibold text-slate-700">
          <span>Use Up/Down arrows to navigate, Enter to run, Esc to close</span>
          <span className="font-mono">Ctrl+K / Cmd+K</span>
        </div>
      </div>
    </div>
  );
}

/**
 * 21st.dev / Skiper-UI inspired Cmd+K / Ctrl+K quick command palette for jumping
 * between dashboard sections, switching cities, toggling AQI standards, and running actions.
 */
export function CommandPalette({
  open,
  onOpenChange,
  ...rest
}: CommandPaletteProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onOpenChange(!open);
      } else if (open && event.key === "Escape") {
        event.preventDefault();
        onOpenChange(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  if (!open) return null;

  return (
    <PaletteDialogBody
      {...rest}
      onClose={() => onOpenChange(false)}
    />
  );
}
