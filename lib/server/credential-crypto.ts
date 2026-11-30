import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { ApiError } from "./http";

function encryptionKey() {
  const key = Buffer.from(process.env.TOKEN_ENCRYPTION_KEY || "", "base64");
  if (key.length !== 32) throw new ApiError(503, "Private credential encryption is not configured. Configure a 32-byte server encryption key.");
  return key;
}

function associatedData(ownerId: string, provider: string) {
  return Buffer.from(JSON.stringify({ application: "job-hunter", ownerId, provider }), "utf8");
}

export function encryptProviderCredential(value: string, ownerId: string, provider: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(associatedData(ownerId, provider));
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptProviderCredential(value: string, ownerId: string, provider: string): string {
  const key = encryptionKey();
  try {
    const parts = value.split(".");
    if (parts.length !== 3 || parts.some(part => !/^[A-Za-z0-9_-]+$/.test(part))) throw new Error("Invalid ciphertext");
    const iv = Buffer.from(parts[0], "base64url"), tag = Buffer.from(parts[1], "base64url");
    if (iv.length !== 12 || tag.length !== 16 || value.length > 2048) throw new Error("Invalid ciphertext");
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAAD(associatedData(ownerId, provider));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(Buffer.from(parts[2], "base64url")), decipher.final()]).toString("utf8");
  } catch {
    throw new ApiError(503, "The saved provider credential cannot be read. Remove it and reconnect securely.");
  }
}
