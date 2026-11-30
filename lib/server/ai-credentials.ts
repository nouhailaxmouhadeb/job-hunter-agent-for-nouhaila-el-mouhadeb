import "server-only";
import { z } from "zod";
import { adminDb, databaseConfigured } from "./db";
import { ApiError } from "./http";
import { decryptProviderCredential, encryptProviderCredential } from "./credential-crypto";

const PROVIDER = "google-gemini";
export const googleApiKeySchema = z.string().trim().min(36).max(200).regex(/^AIza[A-Za-z0-9_-]+$/);

function configuredOwnerId() {
  const ownerId = process.env.OWNER_USER_ID?.trim();
  if (!ownerId || !z.uuid().safeParse(ownerId).success) throw new ApiError(503, "The private workspace owner is not configured.");
  return ownerId;
}

function assertOwner(ownerId: string) {
  if (ownerId !== configuredOwnerId()) throw new ApiError(403, "Provider credentials are restricted to the configured workspace owner.");
}

export async function hasSavedGeminiKey(ownerId: string): Promise<boolean> {
  if (!databaseConfigured()) return false;
  assertOwner(ownerId);
  const { data, error } = await adminDb().from("private_credentials").select("owner_id")
    .eq("owner_id", ownerId).eq("provider", PROVIDER).maybeSingle();
  // Older deployments may run briefly before this additive migration is applied.
  if (error?.code === "42P01" || error?.code === "PGRST205") return false;
  if (error) throw new ApiError(503, "Private AI connection status could not be loaded. No provider fallback was attempted.");
  return Boolean(data);
}

export async function saveGeminiKey(ownerId: string, apiKey: string): Promise<void> {
  assertOwner(ownerId);
  const parsed = googleApiKeySchema.safeParse(apiKey);
  if (!parsed.success) throw new ApiError(400, "Enter a valid Google AI Studio API key.");
  const encrypted = encryptProviderCredential(parsed.data, ownerId, PROVIDER);
  const { error } = await adminDb().from("private_credentials").upsert({
    owner_id: ownerId, provider: PROVIDER, encrypted_api_key: encrypted, updated_at: new Date().toISOString(),
  }, { onConflict: "owner_id,provider" });
  if (error) throw new ApiError(503, "The private AI connection could not be saved. Check its database migration and encryption setup.");
}

export async function deleteGeminiKey(ownerId: string): Promise<void> {
  assertOwner(ownerId);
  const { error } = await adminDb().from("private_credentials").delete().eq("owner_id", ownerId).eq("provider", PROVIDER);
  if (error) throw new ApiError(503, "The private AI connection could not be removed.");
}

export async function savedGeminiKey(): Promise<string> {
  const ownerId = configuredOwnerId();
  const { data, error } = await adminDb().from("private_credentials").select("encrypted_api_key")
    .eq("owner_id", ownerId).eq("provider", PROVIDER).maybeSingle();
  if (error) throw new ApiError(503, "The private AI connection could not be loaded. No provider fallback was attempted.");
  if (!data) throw new ApiError(409, "The private AI connection changed. Check its settings and retry explicitly.");
  const key = decryptProviderCredential(data.encrypted_api_key, ownerId, PROVIDER);
  if (!googleApiKeySchema.safeParse(key).success) throw new ApiError(503, "The saved Google credential is invalid. Remove it and reconnect securely.");
  return key;
}
