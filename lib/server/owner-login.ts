import { ApiError } from "./http";

type EmailLinkToken = { token_hash: string; type: "email" | "magiclink" };

/** Read a provider email link without visiting it or following its redirect. */
export function emailLinkToken(input: string, supabaseUrl: string): EmailLinkToken {
  const invalid = () => new ApiError(400, "Paste the original, unused sign-in link from your email.");
  const value = input.trim();
  if (!value || value.length > 2048 || /[\u0000-\u0020\u007f]/.test(value)) throw invalid();
  let provider: URL;
  let link: URL;
  try { provider = new URL(supabaseUrl); }
  catch { throw new ApiError(503, "The private sign-in service is not configured."); }
  if (provider.protocol !== "https:" || provider.username || provider.password || provider.port ||
      provider.search || provider.hash || !["", "/"].includes(provider.pathname)) {
    throw new ApiError(503, "The private sign-in service is not configured.");
  }
  try { link = new URL(value); } catch { throw invalid(); }
  if (link.origin !== provider.origin || link.protocol !== "https:" || link.username || link.password ||
      link.port || link.pathname !== "/auth/v1/verify" || link.hash) throw invalid();
  const tokenValues = [...link.searchParams.getAll("token"), ...link.searchParams.getAll("token_hash")];
  const types = link.searchParams.getAll("type");
  if (tokenValues.length !== 1 || types.length !== 1 ||
      !["email", "magiclink"].includes(types[0]) || !/^[A-Za-z0-9_-]{20,512}$/.test(tokenValues[0])) throw invalid();
  return { token_hash: tokenValues[0], type: types[0] as EmailLinkToken["type"] };
}

interface OwnerLinkAuth {
  verifyOtp(token: EmailLinkToken): Promise<{ error: unknown; data: { session: { access_token?: string } | null } }>;
  getUser(): Promise<{ error: unknown; data: { user: { id: string; email?: string } | null } }>;
  signOut(options: { scope: "local" }): Promise<unknown>;
}

/** The provider must verify the one-use email proof before any owner session is accepted. */
export async function verifyOwnerEmailLink(
  input: string,
  configuration: { supabaseUrl: string; ownerEmail: string; ownerId?: string },
  auth: OwnerLinkAuth,
) {
  if (!configuration.ownerEmail.trim()) throw new ApiError(503, "The private workspace owner is not configured.");
  const token = emailLinkToken(input, configuration.supabaseUrl);
  const { data, error } = await auth.verifyOtp(token);
  if (error || !data.session?.access_token) {
    throw new ApiError(401, "This sign-in link is invalid, expired, or already used. Request a fresh email and copy its link before opening it.");
  }
  let verified: Awaited<ReturnType<OwnerLinkAuth["getUser"]>>;
  try { verified = await auth.getUser(); }
  catch {
    await auth.signOut({ scope: "local" });
    throw new ApiError(503, "The sign-in service could not confirm your account. Please try again.");
  }
  const user = verified.data.user;
  if (verified.error || !user?.email || user.email.trim().toLowerCase() !== configuration.ownerEmail.trim().toLowerCase() ||
      (configuration.ownerId && user.id !== configuration.ownerId)) {
    await auth.signOut({ scope: "local" });
    throw new ApiError(403, "This private workspace is reserved for its owner.");
  }
  return { id: user.id, email: user.email };
}
