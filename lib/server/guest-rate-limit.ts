import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { ApiError } from "./http";

// Vercel overwrites this header at its edge. Never trust arbitrary forwarded
// headers on another hosting platform. No raw address is persisted or logged.
// https://vercel.com/docs/headers/request-headers#x-vercel-forwarded-for
export function guestSignupFingerprint(request: Request, environment: { VERCEL?: string; NODE_ENV?: string; TOKEN_ENCRYPTION_KEY?: string } = process.env) {
  const secret = environment.TOKEN_ENCRYPTION_KEY;
  if (!secret || Buffer.from(secret, "base64").length !== 32)
    throw new ApiError(503, "Private guest access is not configured yet.");
  let address = "local-development";
  if (environment.VERCEL === "1") {
    const forwarded = request.headers.get("x-vercel-forwarded-for")?.trim();
    if (!forwarded || !isIP(forwarded))
      throw new ApiError(503, "The secure guest access check could not be completed.");
    address = forwarded;
  } else if (environment.NODE_ENV === "production") {
    throw new ApiError(503, "Configure a trusted hosting IP header before enabling guest access.");
  }
  return createHmac("sha256", Buffer.from(secret, "base64")).update(`job-hunter:guest-signup:v1:${address}`).digest("hex");
}
