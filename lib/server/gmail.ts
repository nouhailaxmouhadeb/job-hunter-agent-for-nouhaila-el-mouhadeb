import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from "node:crypto";
import type { ApplicationDraft } from "../types";
import { safeEqual, validateDraftForSend } from "../approval";
import { adminDb } from "./db";
import { ApiError, appOrigin } from "./http";

function encryptionKey() {
  const key = Buffer.from(process.env.TOKEN_ENCRYPTION_KEY || "", "base64");
  if (key.length !== 32)
    throw new ApiError(
      503,
      "Configure a 32-byte base64 TOKEN_ENCRYPTION_KEY before connecting Gmail.",
    );
  return key;
}
export function gmailConfigured() {
  return Boolean(
    process.env.GOOGLE_OAUTH_CLIENT_ID &&
      process.env.GOOGLE_OAUTH_CLIENT_SECRET &&
      process.env.TOKEN_ENCRYPTION_KEY,
  );
}
export function encryptRefreshToken(value: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  return `${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${encrypted.toString("base64url")}`;
}
function decryptRefreshToken(value: string) {
  const parts = value.split(".");
  if (parts.length !== 3)
    throw new ApiError(
      503,
      "Reconnect Gmail: its encrypted credentials are invalid.",
    );
  const decipher = createDecipheriv(
    "aes-256-gcm",
    encryptionKey(),
    Buffer.from(parts[0], "base64url"),
  );
  decipher.setAuthTag(Buffer.from(parts[1], "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(parts[2], "base64url")),
    decipher.final(),
  ]).toString("utf8");
}
export function createOAuthState(ownerId: string) {
  const data = Buffer.from(
    JSON.stringify({
      ownerId,
      nonce: randomBytes(24).toString("hex"),
      expiresAt: Date.now() + 600_000,
    }),
  ).toString("base64url");
  const signature = createHmac("sha256", encryptionKey())
    .update(data)
    .digest("base64url");
  return `${data}.${signature}`;
}
export function verifyOAuthState(state: string, ownerId: string) {
  const [data, signature] = state.split(".");
  if (
    !data ||
    !signature ||
    !safeEqual(
      createHmac("sha256", encryptionKey()).update(data).digest("base64url"),
      signature,
    )
  )
    throw new ApiError(
      403,
      "Gmail connection state is invalid. Please try connecting again.",
    );
  try {
    const parsed = JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
    if (parsed.ownerId !== ownerId || parsed.expiresAt < Date.now())
      throw new Error("expired");
  } catch {
    throw new ApiError(
      403,
      "Gmail connection expired. Please try connecting again.",
    );
  }
}
export function gmailConnectURL(state: string) {
  if (!gmailConfigured())
    throw new ApiError(503, "Complete Gmail OAuth server configuration first.");
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_OAUTH_CLIENT_ID!,
    redirect_uri: `${appOrigin()}/api/gmail/callback`,
    response_type: "code",
    scope: "https://www.googleapis.com/auth/gmail.send",
    access_type: "offline",
    prompt: "consent",
    state,
    include_granted_scopes: "false",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}
export async function exchangeGmailCode(code: string, ownerId: string) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_OAUTH_CLIENT_ID!,
      client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET!,
      code,
      grant_type: "authorization_code",
      redirect_uri: `${appOrigin()}/api/gmail/callback`,
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok)
    throw new ApiError(502, "Google could not complete the Gmail connection.");
  const tokens = await response.json();
  if (!tokens.refresh_token)
    throw new ApiError(
      400,
      "Google did not return an offline refresh token. Revoke this app in Google settings, then reconnect.",
    );
  const grantedScopes = String(tokens.scope || "").split(" ");
  if (!grantedScopes.includes("https://www.googleapis.com/auth/gmail.send"))
    throw new ApiError(403, "Gmail sending permission was not granted.");
  const { error } = await adminDb()
    .from("oauth_tokens")
    .upsert(
      {
        owner_id: ownerId,
        provider: "gmail",
        encrypted_refresh_token: encryptRefreshToken(tokens.refresh_token),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "owner_id,provider" },
    );
  if (error)
    throw new ApiError(500, "Could not securely save the Gmail connection.");
}
export async function gmailAccessToken(ownerId: string) {
  const { data, error } = await adminDb()
    .from("oauth_tokens")
    .select("encrypted_refresh_token")
    .eq("owner_id", ownerId)
    .eq("provider", "gmail")
    .maybeSingle();
  if (error || !data)
    throw new ApiError(
      409,
      "Connect Gmail before approving an email application.",
    );
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_OAUTH_CLIENT_ID!,
      client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET!,
      refresh_token: decryptRefreshToken(data.encrypted_refresh_token),
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok)
    throw new ApiError(
      409,
      "Gmail authorization expired or was revoked. Reconnect Gmail.",
    );
  const tokens = await response.json();
  if (!tokens.access_token)
    throw new ApiError(
      502,
      "Google did not provide a sending token. Reconnect Gmail.",
    );
  return tokens.access_token as string;
}
export interface MailAttachment {
  fileName: string;
  contentType: string;
  bytes: Buffer;
}
function base64Lines(value: Buffer) {
  return (
    value
      .toString("base64")
      .match(/.{1,76}/g)
      ?.join("\r\n") || ""
  );
}
function cleanFileName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "CV.pdf";
}
export function buildMIME(
  draft: ApplicationDraft,
  attachments: MailAttachment[],
) {
  validateDraftForSend(draft);
  const boundary = `jobhunter_${randomBytes(18).toString("hex")}`;
  const parts = [
    `To: ${draft.recipient}`,
    `Subject: =?UTF-8?B?${Buffer.from(draft.subject).toString("base64")}?=`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    base64Lines(Buffer.from(draft.body, "utf8")),
  ];
  const files = [...attachments];
  if (draft.coverLetter.trim())
    files.push({
      fileName: "Nouhaila_El_Mouhadeb_Cover_Letter.txt",
      contentType: "text/plain; charset=UTF-8",
      bytes: Buffer.from(draft.coverLetter, "utf8"),
    });
  for (const file of files) {
    const filename = cleanFileName(file.fileName);
    parts.push(
      `--${boundary}`,
      `Content-Type: ${file.contentType}`,
      "Content-Transfer-Encoding: base64",
      `Content-Disposition: attachment; filename="${filename}"`,
      "",
      base64Lines(file.bytes),
    );
  }
  parts.push(`--${boundary}--`, "");
  return Buffer.from(parts.join("\r\n")).toString("base64url");
}
export async function sendApprovedEmail(
  accessToken: string,
  draft: ApplicationDraft,
  attachments: MailAttachment[],
) {
  const raw = buildMIME(draft, attachments);
  // There is deliberately no automatic retry: an interrupted response may have sent the message.
  const response = await fetch(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw }),
      signal: AbortSignal.timeout(45_000),
    },
  );
  if (!response.ok)
    throw new Error(
      "Gmail did not confirm sending. Check Sent Mail before preparing another attempt.",
    );
  const result = await response.json();
  if (!result.id)
    throw new Error(
      "Gmail returned no message ID. Check Sent Mail before retrying.",
    );
  return result.id as string;
}
export async function disconnectGmail(ownerId: string) {
  const db = adminDb();
  const { data, error } = await db
    .from("oauth_tokens")
    .select("encrypted_refresh_token")
    .eq("owner_id", ownerId)
    .eq("provider", "gmail")
    .maybeSingle();
  if (error) throw new ApiError(500, "Could not load the Gmail connection.");
  let revoked = true;
  if (data) {
    try {
      const result = await fetch("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          token: decryptRefreshToken(data.encrypted_refresh_token),
        }),
        signal: AbortSignal.timeout(15_000),
      });
      revoked = result.ok;
    } catch {
      revoked = false;
    }
    const { error: deleteError } = await db
      .from("oauth_tokens")
      .delete()
      .eq("owner_id", ownerId)
      .eq("provider", "gmail");
    if (deleteError)
      throw new ApiError(500, "Could not remove the stored Gmail connection.");
  }
  return {
    connected: false,
    revoked,
    message: revoked
      ? "Gmail disconnected."
      : "Local connection removed. Also revoke the app in your Google account security settings.",
  };
}
