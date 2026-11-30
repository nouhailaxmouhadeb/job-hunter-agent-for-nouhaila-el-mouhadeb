import test from "node:test";
import assert from "node:assert/strict";
import { emailLinkToken, verifyOwnerEmailLink } from "../lib/server/owner-login";

const provider = "https://example-project.supabase.co";
const hash = `pkce_${"a".repeat(56)}`;
const magicLink = `${provider}/auth/v1/verify?token=${hash}&type=magiclink&redirect_to=http%3A%2F%2Flocalhost%3A3000`;

test("original provider links yield only the one-use email proof, ignoring redirect destinations", () => {
  assert.deepEqual(emailLinkToken(magicLink, provider), { token_hash: hash, type: "magiclink" });
  assert.deepEqual(emailLinkToken(`${provider}/auth/v1/verify?token_hash=${hash}&type=email`, provider), { token_hash: hash, type: "email" });
});

test("only the exact HTTPS provider and email sign-in links can be verified", () => {
  for (const link of [
    magicLink.replace("https:", "http:"), magicLink.replace(".supabase.co", ".supabase.co.attacker.test"),
    magicLink.replace("https://", "https://attacker@"), magicLink.replace("/auth/v1/verify", "/somewhere"),
    magicLink.replace("type=magiclink", "type=recovery"), magicLink.replace("type=magiclink", "type=invite"),
    `${magicLink}&token_hash=${hash}`, `${magicLink}&type=email`, `${magicLink}#access_token=private`,
    magicLink.replace(hash, "short"), magicLink.replace(hash, "a%0D%0Aheader"),
    magicLink.replace("supabase.co", "supabase.co:444"), "x".repeat(2049),
  ]) assert.throws(() => emailLinkToken(link, provider), /original, unused sign-in link/);
});

test("invalid links never contact authentication and provider failures never echo the proof", async () => {
  let calls = 0;
  const auth = {
    async verifyOtp() { calls++; return { error: { message: hash }, data: { session: null } }; },
    async getUser() { throw new Error("Not called"); },
    async signOut() {},
  };
  await assert.rejects(verifyOwnerEmailLink(magicLink.replace("type=magiclink", "type=recovery"), { supabaseUrl: provider, ownerEmail: "owner@example.test" }, auth));
  assert.equal(calls, 0);
  await assert.rejects(verifyOwnerEmailLink(magicLink, { supabaseUrl: provider, ownerEmail: "owner@example.test" }, auth), (error: unknown) => {
    assert.equal((error as Error).message.includes(hash), false);
    return true;
  });
  assert.equal(calls, 1);
});

test("a verified owner session is accepted without following the supplied URL", async () => {
  let verifiedInput: unknown;
  const auth = {
    async verifyOtp(token: unknown) { verifiedInput = token; return { error: null, data: { session: { access_token: "synthetic-session" } } }; },
    async getUser() { return { error: null, data: { user: { id: "owner-id", email: "OWNER@example.test" } } }; },
    async signOut() { assert.fail("The legitimate owner should remain signed in"); },
  };
  assert.deepEqual(await verifyOwnerEmailLink(magicLink, { supabaseUrl: provider, ownerEmail: "owner@example.test", ownerId: "owner-id" }, auth), { id: "owner-id", email: "OWNER@example.test" });
  assert.deepEqual(verifiedInput, { token_hash: hash, type: "magiclink" });
});

test("nonowner or unverifiable sessions are cleared locally without signing out other devices", async () => {
  for (const user of [{ id: "other-id", email: "other@example.test" }, { id: "other-id", email: "owner@example.test" }]) {
    let scope: unknown;
    const auth = {
      async verifyOtp() { return { error: null, data: { session: { access_token: "synthetic-session" } } }; },
      async getUser() { return { error: null, data: { user } }; },
      async signOut(options: unknown) { scope = options; },
    };
    await assert.rejects(verifyOwnerEmailLink(magicLink, { supabaseUrl: provider, ownerEmail: "owner@example.test", ownerId: "owner-id" }, auth), /reserved for its owner/);
    assert.deepEqual(scope, { scope: "local" });
  }
});
