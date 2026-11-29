"use client";

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowRight,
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
import { APP_CONFIG } from "@/config/app.config";
import type { AqiStandard } from "@/types/contracts";
import { scrollToElementById } from "@/utils";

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
  onOpenChat?: () => void;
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
  icon: "air" | "forecast" | "sun" | "users" | "sparkles" | "sliders" | "chat" | "city" | "locate" | "contrast" | "senior";
  onSelect: () => void;
}

interface CloseOptions {
  restoreFocus?: boolean;
}

function CommandIcon({ kind }: { kind: PaletteCommandItem["icon"] }) {
  const cls = "h-4 w-4 shrink-0";
  switch (kind) {
    case "air":
      return <Wind className={cls} aria-hidden="true" />;
    case "forecast":
      return <Activity className={cls} aria-hidden="true" />;
    case "sun":
      return <Sun className={cls} aria-hidden="true" />;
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
  onClose: (options?: CloseOptions) => void;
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
  onOpenChat,
  onToggleHighContrast,
  onToggleSeniorMode,
  onClose,
}: PaletteDialogBodyProps) {
  const [query, setQuery] = useState<string>("");
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const searchInputId = useId();
  const listboxId = useId();
  const optionIdPrefix = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const optionRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const allItems = useMemo<PaletteCommandItem[]>(() => {
    const sections: PaletteCommandItem[] = [
      {
        id: "sec-aq",
        group: "Sections",
        label: "Air Quality, Pollutants & Conditions",
        subtitle: "AQI gauge, pollutants & comfort",
        keywords: "section aqi pollutants air quality banner comfort",
        badge: "Section",
        icon: "air",
        onSelect: () => {
          onClose({ restoreFocus: false });
          scrollToElementById("aq-banner-section");
        },
      },
      {
        id: "sec-forecast",
        group: "Sections",
        label: "2h Washout, Day/Night & 5-Day Forecast",
        subtitle: "2h cast, sub-day & 5-day",
        keywords: "section forecast washout minutecast day night 5 day",
        badge: "Section",
        icon: "forecast",
        onSelect: () => {
          onClose({ restoreFocus: false });
          scrollToElementById("extended-forecast-section");
        },
      },
      {
        id: "sec-astro",
        group: "Sections",
        label: "Sun, Moon & Health Risk Matrix",
        subtitle: "Solar arc & 8 health indices",
        keywords: "section sun moon astronomy asthma sinus dust running cycling pollen",
        badge: "Section",
        icon: "sun",
        onSelect: () => {
          onClose({ restoreFocus: false });
          scrollToElementById("astronomy-health-section");
        },
      },
      {
        id: "sec-profiles",
        group: "Sections",
        label: "Family Household Profiles",
        subtitle: "Members, stove & commute setup",
        keywords: "section family profile household members stove",
        badge: "Section",
        icon: "users",
        onSelect: () => {
          onClose({ restoreFocus: false });
          scrollToElementById("family-profile-section");
        },
      },
      {
        id: "sec-plan",
        group: "Sections",
        label: "GenAI Smog Action Plan",
        subtitle: "Routine, IAQ hacks & bulletin",
        keywords: "section action plan gemini routine hacks advisory",
        badge: "Section",
        icon: "sparkles",
        onSelect: () => {
          onClose({ restoreFocus: false });
          scrollToElementById("smog-plan-section");
        },
      },
      {
        id: "sec-sim",
        group: "Sections",
        label: "Direct Impact Simulator & Tracker",
        subtitle: "HEPA, N95 dose & action log",
        keywords: "section simulator impact dose tracker sqlite",
        badge: "Section",
        icon: "sliders",
        onSelect: () => {
          onClose({ restoreFocus: false });
          scrollToElementById("impact-simulator-section");
        },
      },
      {
        id: "sec-chat",
        group: "Sections",
        label: "VayuGuard GenAI Assistant",
        subtitle: "Grounded household Q&A",
        keywords: "section assistant chat copilot question",
        badge: "Section",
        icon: "chat",
        onSelect: () => {
          onClose({ restoreFocus: false });
          if (onOpenChat) {
            onOpenChat();
          } else {
            scrollToElementById("copilot-chat-section");
          }
        },
      },
    ];

    const cities: PaletteCommandItem[] = APP_CONFIG.quickCities.map((city) => {
      const isActive = currentCity.trim().toLowerCase() === city.toLowerCase();
      return {
        id: `city-${city.toLowerCase().replace(/\s+/g, "-")}`,
        group: "Cities",
        label: `Switch city to ${city}`,
        subtitle: isActive ? "Active station" : "Live AQI & outlook",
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
        subtitle: `Active: ${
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
          ? "Generate household plan now"
          : "Waiting for city & profile",
        keywords: "generate smog action plan gemini run ai",
        badge: "GenAI",
        disabled: !canGeneratePlan,
        icon: "sparkles",
        onSelect: () => {
          if (!canGeneratePlan) return;
          onClose({ restoreFocus: false });
          scrollToElementById("smog-plan-section");
          onGeneratePlan();
        },
      },
      {
        id: "ctrl-locate",
        group: "Controls",
        label: "Use Current Browser Location",
        subtitle: "Sample local device coordinates",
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
        subtitle: "WCAG AAA monochrome theme",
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
        subtitle: "Large text & 48px targets",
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
    onOpenChat,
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
  const activeItem = filteredItems[safeActiveIndex];
  const activeOptionId = activeItem ? `${optionIdPrefix}-${activeItem.id}` : undefined;

  useEffect(() => {
    if (!activeItem) return;
    optionRefs.current[activeItem.id]?.scrollIntoView({ block: "nearest" });
  }, [activeItem]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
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
      return;
    }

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
    } else if (event.key === "Enter" && document.activeElement === inputRef.current) {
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
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 p-4 pt-12 backdrop-blur-md sm:pt-20"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Quick command palette"
        onKeyDown={handleKeyDown}
        className="atmos-modal-card w-full max-w-2xl overflow-hidden"
      >
        {/* Search Input Header */}
        <div className="atmos-divider flex items-center gap-2.5 border-b px-4 py-3">
          <Search className="atmos-muted h-4 w-4 shrink-0" aria-hidden="true" />
          <label htmlFor={searchInputId} className="sr-only">
            Filter workspace sections, cities, and commands
          </label>
          <input
            ref={inputRef}
            id={searchInputId}
            type="search"
            role="combobox"
            aria-expanded={true}
            aria-haspopup="listbox"
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={activeOptionId}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Jump to section, switch city, or toggle mode..."
            className="atmos-palette-input atmos-ink w-full rounded-xl border-0 bg-transparent px-2 py-1 text-sm font-medium"
          />
          <button
            type="button"
            onClick={() => onClose()}
            aria-label="Esc — Close command palette"
            className="atmos-pill px-2.5 py-1 text-xs"
          >
            <span aria-hidden="true" className="font-mono text-[11px]">
              Esc
            </span>
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Filtered Command List */}
        <div
          id={listboxId}
          role="listbox"
          aria-label="Available quick commands"
          className="max-h-[60vh] overflow-y-auto p-3"
        >
          {filteredItems.length === 0 ? (
            <p className="atmos-muted px-3 py-6 text-center text-sm font-medium">
              No matching command or city for &ldquo;{query}&rdquo;.
            </p>
          ) : (
            <div className="space-y-4">
              {groups.map((groupName) => {
                const groupItems = filteredItems.filter(
                  (item) => item.group === groupName,
                );
                if (groupItems.length === 0) return null;
                const groupLabelId = `${optionIdPrefix}-group-${groupName.toLowerCase()}`;
                return (
                  <div key={groupName} role="group" aria-labelledby={groupLabelId}>
                    <div
                      id={groupLabelId}
                      className="atmos-muted px-2.5 pb-1.5 text-[11px] font-extrabold uppercase tracking-wider"
                    >
                      {groupName}
                    </div>
                    <div className="space-y-1.5">
                      {groupItems.map((item) => {
                        const globalIndex = filteredItems.findIndex(
                          (entry) => entry.id === item.id,
                        );
                        const isHighlighted = globalIndex === safeActiveIndex;
                        const optionId = `${optionIdPrefix}-${item.id}`;
                        return (
                          <button
                            key={item.id}
                            id={optionId}
                            ref={(el) => {
                              optionRefs.current[item.id] = el;
                            }}
                            type="button"
                            role="option"
                            aria-selected={isHighlighted}
                            disabled={item.disabled}
                            data-highlighted={isHighlighted ? "true" : "false"}
                            onMouseEnter={() => setActiveIndex(globalIndex)}
                            onClick={item.onSelect}
                            className="atmos-palette-item atmos-ink flex w-full items-center justify-between gap-3 rounded-2xl px-3 py-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <span className="atmos-hc-solid flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15">
                                <CommandIcon kind={item.icon} />
                              </span>
                              <div className="min-w-0">
                                <div className="atmos-ink truncate text-sm font-bold">
                                  {item.label}
                                </div>
                                <div className="atmos-muted truncate text-xs">
                                  {item.subtitle}
                                </div>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              {item.badge && (
                                <span className="vg-badge atmos-hc-solid rounded-full border border-white/25 bg-white/15 px-2.5 py-0.5 font-mono text-[10px] font-extrabold">
                                  {item.badge}
                                </span>
                              )}
                              <ArrowRight
                                className="atmos-muted h-3.5 w-3.5"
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
        <div className="atmos-divider atmos-muted flex flex-wrap items-center justify-between gap-2 border-t bg-white/[0.04] px-4 py-2 text-[11px] font-semibold">
          <span>↑↓ navigate · Enter select · Tab cycle · Esc close</span>
          <span className="font-mono">⌘K / Ctrl+K</span>
        </div>
      </div>
    </div>
  );
}

/**
 * One UI frosted-glass Cmd+K / Ctrl+K quick command palette for jumping
 * between dashboard sections, switching cities, toggling AQI standards, and running actions.
 */
export function CommandPalette({
  open,
  onOpenChange,
  ...rest
}: CommandPaletteProps) {
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const suppressFocusRestoreRef = useRef<boolean>(false);
  const wasOpenRef = useRef<boolean>(false);

  const handleClose = useCallback(
    (options?: CloseOptions) => {
      if (options?.restoreFocus === false) {
        suppressFocusRestoreRef.current = true;
      }
      onOpenChange(false);
    },
    [onOpenChange],
  );

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      suppressFocusRestoreRef.current = false;
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
    } else if (!open && wasOpenRef.current) {
      if (!suppressFocusRestoreRef.current) {
        previousFocusRef.current?.focus();
      }
      suppressFocusRestoreRef.current = false;
      previousFocusRef.current = null;
    }
    wasOpenRef.current = open;
  }, [open]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onOpenChange(!open);
      } else if (open && event.key === "Escape") {
        event.preventDefault();
        handleClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleClose, open, onOpenChange]);

  if (!open) return null;

  return <PaletteDialogBody {...rest} onClose={handleClose} />;
}
