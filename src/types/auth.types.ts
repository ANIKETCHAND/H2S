import { z } from "zod";

export const AuthProviderSchema = z.enum(["google", "demo"]);
export type AuthProvider = z.infer<typeof AuthProviderSchema>;

export const UserSessionSchema = z.object({
  id: z.string().min(1),
  googleSub: z.string().min(1).optional(),
  email: z.string().email().optional(),
  name: z.string().min(1),
  avatarUrl: z.string().url().optional(),
  provider: AuthProviderSchema,
  createdAtIso: z.string().min(1),
  lastLoginIso: z.string().min(1),
});
export type UserSession = z.infer<typeof UserSessionSchema>;

export const SessionStatusResponseSchema = z.object({
  authenticated: z.boolean(),
  user: UserSessionSchema.nullable(),
  googleOAuthConfigured: z.boolean(),
});
export type SessionStatusResponse = z.infer<typeof SessionStatusResponseSchema>;

export const DemoSignInRequestSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters.").max(80),
  email: z.preprocess(
    (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
    z.string().trim().email("Please enter a valid email address.").max(160).optional()
  ),
  redirectTo: z.string().trim().max(200).optional(),
});
export type DemoSignInRequest = z.input<typeof DemoSignInRequestSchema>;
export type ParsedDemoSignInRequest = z.infer<typeof DemoSignInRequestSchema>;
