/**
 * Formats an ISO timestamp into a concise local date/time label for UI display.
 */
export function formatObservedTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Extracts a `HH:MM` hour label from an ISO timestamp, falling back to `fallbackHour`.
 */
export function formatHourLabel(isoOrTimestamp: string, fallbackHour: number): string {
  const match = /T(\d{2}:\d{2})/.exec(isoOrTimestamp);
  if (match?.[1]) {
    return match[1];
  }
  return `${String(fallbackHour).padStart(2, "0")}:00`;
}

/**
 * Extracts the integer hour `[0..23]` from an ISO timestamp, falling back to `fallbackHour`.
 */
export function extractHourOfDay(isoOrTimestamp: string, fallbackHour: number): number {
  const match = /T(\d{2}):/.exec(isoOrTimestamp);
  if (match?.[1]) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 23) {
      return parsed;
    }
  }
  return fallbackHour;
}
