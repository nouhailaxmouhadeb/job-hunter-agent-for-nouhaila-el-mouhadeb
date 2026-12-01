import { ApiError } from "./http";

export type GeminiProvider = "google" | "vercel";
export interface GeminiConfiguration {
  provider: GeminiProvider;
  model: string;
  configured: boolean;
  authentication: "google-api-key" | "owner-google-api-key" | "gateway-api-key" | "vercel-oidc";
}

export interface WorkspaceGeminiConfiguration extends GeminiConfiguration {
  /** Presence only. No credential value is returned to the browser. */
  hasWorkspaceKey: boolean;
  /** Backwards-compatible UI alias; always refers to this workspace's key. */
  hasOwnerKey: boolean;
  credentialScope: "primary-owner" | "private-workspace";
}

// Both identifiers were checked against the official Google model docs and the
// live Vercel model catalogue. Changing transport never changes the AI provider.
export const DEFAULT_GEMINI_MODEL = "gemini-3.1-flash-lite";
export const AI_MAX_INPUT_BYTES = 150_000;
export const AI_MAX_OUTPUT_TOKENS = 6_000;
export const AI_REQUEST_TIMEOUT_MS = 90_000;

export function geminiConfiguration(
  environment: Partial<NodeJS.ProcessEnv> = process.env,
  hasOwnerKey = false,
): GeminiConfiguration {
  const requested = environment.GEMINI_PROVIDER?.trim();
  if (requested && requested !== "google" && requested !== "vercel") {
    throw new ApiError(503, "GEMINI_PROVIDER must be google or vercel.");
  }
  // Saving a private Google key explicitly selects direct Google requests. A
  // failed direct request never silently falls back to billed Gateway usage.
  const provider: GeminiProvider = hasOwnerKey ? "google" : requested === "google" || requested === "vercel" ? requested :
    (environment.GEMINI_API_KEY?.trim()
      ? "google"
      : environment.VERCEL === "1" || environment.AI_GATEWAY_API_KEY?.trim() || environment.VERCEL_OIDC_TOKEN?.trim()
        ? "vercel"
        : "google");
  const requestedModel = environment.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const baseModel = requestedModel.startsWith("google/")
    ? requestedModel.slice("google/".length)
    : requestedModel;
  if (!/^gemini-[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/.test(baseModel)) {
    throw new ApiError(503, "GEMINI_MODEL must be a valid Gemini model identifier.");
  }
  if (provider === "google") {
    return {
      provider,
      model: baseModel,
      configured: hasOwnerKey || Boolean(environment.GEMINI_API_KEY?.trim()),
      authentication: hasOwnerKey ? "owner-google-api-key" : "google-api-key",
    };
  }
  return {
    provider,
    model: `google/${baseModel}`,
    configured: Boolean(environment.AI_GATEWAY_API_KEY?.trim() || environment.VERCEL === "1" || environment.VERCEL_OIDC_TOKEN?.trim()),
    authentication: environment.AI_GATEWAY_API_KEY?.trim() ? "gateway-api-key" : "vercel-oidc",
  };
}

export async function resolvedGeminiConfiguration(
  workspaceId: string,
  environment: Partial<NodeJS.ProcessEnv> = process.env,
  lookupWorkspaceKey: (workspaceId: string) => Promise<boolean> = async workspaceId => {
    const { hasSavedGeminiKey } = await import("./ai-credentials");
    return hasSavedGeminiKey(workspaceId);
  },
): Promise<WorkspaceGeminiConfiguration> {
  // Never infer a credential owner from server settings or an absent cookie.
  // Callers supply the authenticated/worker-validated workspace explicitly.
  if (!isWorkspaceId(workspaceId)) throw new ApiError(403, "An active private workspace is required for AI requests.");
  const primaryOwner = workspaceId === environment.OWNER_USER_ID?.trim();
  const hasWorkspaceKey = await lookupWorkspaceKey(workspaceId);
  // Guests may share a model choice, never the application's Google key,
  // Gateway credits, OIDC identity, or explicitly selected root transport.
  const allowedEnvironment = primaryOwner ? environment : {
    GEMINI_PROVIDER: "google",
    GEMINI_MODEL: environment.GEMINI_MODEL,
  };
  return {
    ...geminiConfiguration(allowedEnvironment, hasWorkspaceKey),
    hasWorkspaceKey,
    hasOwnerKey: hasWorkspaceKey,
    credentialScope: primaryOwner ? "primary-owner" : "private-workspace",
  };
}

export function isWorkspaceId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function gatewayBearerToken(
  environment: Partial<NodeJS.ProcessEnv> = process.env,
  obtainOidcToken: () => Promise<string> = async () => {
    const { getVercelOidcToken } = await import("@vercel/oidc");
    return getVercelOidcToken();
  },
): Promise<string> {
  // Local/CI Gateway keys are supported. Production can use the request's
  // short-lived platform identity without a customer-provided provider key.
  if (environment.AI_GATEWAY_API_KEY?.trim()) return environment.AI_GATEWAY_API_KEY.trim();
  try {
    const token = await obtainOidcToken();
    if (!token) throw new Error("Missing OIDC token");
    return token;
  } catch {
    throw new ApiError(503, "Vercel AI Gateway authentication is unavailable. On Vercel, enable project OIDC; for local development, link the project and refresh its development environment. Never paste credentials into chat.");
  }
}
