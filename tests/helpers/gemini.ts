import { resolvedGeminiConfiguration } from "../../lib/server/ai-config";
import type { GeminiRequestDependencies } from "../../lib/server/gemini";

export const SYNTHETIC_OWNER_ID = "00000000-0000-4000-8000-000000000001";
export const SYNTHETIC_GUEST_ID = "00000000-0000-4000-8000-000000000002";

/** No database, environment mutation, OIDC, or live provider access. */
export function syntheticGeminiDependencies(
  environment: Partial<NodeJS.ProcessEnv> = { OWNER_USER_ID: SYNTHETIC_OWNER_ID, GEMINI_PROVIDER: "google", GEMINI_API_KEY: "synthetic-direct-key-never-sent" },
  privateKeys: ReadonlyMap<string, string> = new Map(),
): GeminiRequestDependencies {
  return {
    configuration: workspaceId => resolvedGeminiConfiguration(workspaceId, environment, async id => privateKeys.has(id)),
    privateKey: async workspaceId => {
      const key = privateKeys.get(workspaceId);
      if (!key) throw new Error("Synthetic workspace has no private key");
      return key;
    },
    gatewayToken: async () => {
      if (!environment.AI_GATEWAY_API_KEY) throw new Error("Synthetic Gateway token is absent");
      return environment.AI_GATEWAY_API_KEY;
    },
    environmentKey: () => environment.GEMINI_API_KEY,
  };
}
