/**
 * Base operational application error carrying a deterministic HTTP status code
 * and machine-readable error identifier.
 */
export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfterSeconds?: number;

  constructor(
    message: string,
    options: {
      status: number;
      code: string;
      retryAfterSeconds?: number;
      cause?: unknown;
    }
  ) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = new.target.name;
    this.status = options.status;
    this.code = options.code;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

/**
 * Raised when client input, query parameters, or JSON payloads fail validation.
 */
export class ValidationError extends AppError {
  constructor(message: string, cause?: unknown) {
    super(message, { status: 400, code: "VALIDATION_ERROR", cause });
  }
}

/**
 * Raised when a requested persisted resource (profile, action log, etc.) does not exist.
 */
export class NotFoundError extends AppError {
  constructor(message: string, cause?: unknown) {
    super(message, { status: 404, code: "NOT_FOUND", cause });
  }
}

/**
 * Raised when geocoding finds zero matching locations for a city query.
 */
export class CityNotFoundError extends AppError {
  constructor(message: string, cause?: unknown) {
    super(message, { status: 404, code: "CITY_NOT_FOUND", cause });
  }
}

/**
 * Raised when a sliding-window rate limiter rejects an incoming request.
 */
export class RateLimitError extends AppError {
  constructor(retryAfterSeconds: number) {
    super(
      `Too many requests. Please wait ${retryAfterSeconds} seconds before trying again.`,
      { status: 429, code: "RATE_LIMITED", retryAfterSeconds }
    );
  }
}

/**
 * Raised when an upstream external provider fails unexpectedly.
 */
export class ExternalServiceError extends AppError {
  constructor(message: string, cause?: unknown) {
    super(message, { status: 502, code: "EXTERNAL_SERVICE_ERROR", cause });
  }
}

/**
 * Raised when database persistence or initialization encounters a fatal error.
 */
export class DatabaseError extends AppError {
  constructor(message: string, cause?: unknown) {
    super(message, { status: 500, code: "DATABASE_ERROR", cause });
  }
}
