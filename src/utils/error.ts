/**
 * Safely extracts a user-displayable error message from an unknown thrown value.
 */
export function getErrorMessage(error: unknown, fallbackMessage: string): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return fallbackMessage;
}
