const CONTROL_CHARS_REGEX =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]|[\u{E0000}-\u{E007F}]/gu;

/**
 * Strips ASCII control characters, zero-width / BOM / word-joiner characters,
 * bidirectional overrides, and Unicode Tag characters (`U+E0000..U+E007F`).
 */
export function stripControlChars(value: string): string {
  return value.replace(CONTROL_CHARS_REGEX, "");
}
