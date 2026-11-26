"use client";

import { useCallback, useSyncExternalStore } from "react";
import { APP_CONFIG } from "@/config/app.config";

const PREFS_EVENT = "vg-accessibility-change";

function subscribeToPreference(callback: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  const onStorage = () => callback();
  window.addEventListener("storage", onStorage);
  window.addEventListener(PREFS_EVENT, onStorage);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(PREFS_EVENT, onStorage);
  };
}

function readBooleanPreference(storageKey: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(storageKey) === "true";
  } catch {
    return false;
  }
}

function writeBooleanPreference(storageKey: string, value: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey, String(value));
    window.dispatchEvent(new Event(PREFS_EVENT));
  } catch {
    // Ignore storage write errors in restricted browsers
  }
}

/**
 * Manages persisted High-Contrast and Simple Senior Mode accessibility toggles
 * using `useSyncExternalStore` so SSR/hydration stays deterministic and instant.
 */
export function useAccessibilityPreferences() {
  const highContrast = useSyncExternalStore(
    subscribeToPreference,
    () => readBooleanPreference(APP_CONFIG.storageKeys.highContrast),
    () => false,
  );

  const seniorMode = useSyncExternalStore(
    subscribeToPreference,
    () => readBooleanPreference(APP_CONFIG.storageKeys.seniorMode),
    () => false,
  );

  const toggleHighContrast = useCallback(() => {
    const current = readBooleanPreference(APP_CONFIG.storageKeys.highContrast);
    writeBooleanPreference(APP_CONFIG.storageKeys.highContrast, !current);
  }, []);

  const toggleSeniorMode = useCallback(() => {
    const current = readBooleanPreference(APP_CONFIG.storageKeys.seniorMode);
    writeBooleanPreference(APP_CONFIG.storageKeys.seniorMode, !current);
  }, []);

  return {
    highContrast,
    seniorMode,
    toggleHighContrast,
    toggleSeniorMode,
  };
}
