import { upsertDemoUser } from "@/db/repositories";
import { ValidationError } from "@/errors";
import { createSessionToken, setSessionCookie } from "@/server/auth";
import { createApiHandler, jsonOk, parseJsonBody } from "@/server/http";
import { mutationRateLimiter, stripControlChars } from "@/server/security";
import { DemoSignInRequestSchema } from "@/types/contracts";

/**
 * Signs in a local or demo evaluator user, persists them in SQLite (`provider: "demo"`),
 * and sets an `HttpOnly` HMAC-signed `vayuguard_session` cookie.
 */
export const POST = createApiHandler<Request>(
  {
    routeName: "api-auth-demo",
    fallbackErrorMessage: "Failed to complete demo sign-in.",
    rateLimiter: mutationRateLimiter,
  },
  async (request) => {
    const parsed = await parseJsonBody(request, DemoSignInRequestSchema);
    const cleanName = stripControlChars(parsed.name).trim();
    if (cleanName.length < 2) {
      throw new ValidationError("Name must contain at least 2 printable characters.");
    }

    const user = await upsertDemoUser({
      name: cleanName,
      email: parsed.email,
    });
    const sessionToken = createSessionToken(user.id, "demo");

    const response = jsonOk(
      { user },
      { headers: { "Cache-Control": "no-store" } }
    );
    setSessionCookie(response, request, sessionToken);
    return response;
  }
);
