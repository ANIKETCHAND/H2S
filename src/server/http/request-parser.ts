import { z } from "zod";
import { getServerConfig } from "@/config/server.config";
import { ValidationError } from "@/errors";

/**
 * Reads, size-checks, parses, and Zod-validates a JSON request body.
 * @throws {ValidationError} If the payload exceeds max size or is invalid JSON.
 * @throws {z.ZodError} If the parsed JSON fails schema validation.
 */
export async function parseJsonBody<T>(
  request: Request,
  schema: z.ZodType<T>
): Promise<T> {
  const { http } = getServerConfig();
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredBytes = Number(contentLengthHeader);
    if (Number.isFinite(declaredBytes) && declaredBytes > http.maxJsonBodyBytes) {
      throw new ValidationError(
        `Request payload exceeds maximum allowed size of ${http.maxJsonBodyBytes} bytes.`
      );
    }
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch (error) {
    throw new ValidationError("Unable to read request body.", error);
  }

  if (Buffer.byteLength(rawText, "utf8") > http.maxJsonBodyBytes) {
    throw new ValidationError(
      `Request payload exceeds maximum allowed size of ${http.maxJsonBodyBytes} bytes.`
    );
  }

  if (rawText.trim().length === 0) {
    throw new ValidationError("Request body must be valid JSON.");
  }

  let rawBody: unknown;
  try {
    rawBody = JSON.parse(rawText);
  } catch {
    throw new ValidationError("Request body must be valid JSON.");
  }

  return schema.parse(rawBody);
}
