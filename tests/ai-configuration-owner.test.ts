import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_GEMINI_MODEL, resolvedGeminiConfiguration } from "../lib/server/ai-config";
import { SYNTHETIC_GUEST_ID as guest, SYNTHETIC_OWNER_ID as owner } from "./helpers/gemini";

test("an explicitly saved workspace key selects direct Google without mutating server settings", async () => {
  const environment = Object.freeze({ OWNER_USER_ID: ` ${owner} `, GEMINI_PROVIDER: "vercel", VERCEL: "1", GEMINI_MODEL: `google/${DEFAULT_GEMINI_MODEL}` });
  const queried: string[] = [];
  const result = await resolvedGeminiConfiguration(owner, environment, async workspaceId => { queried.push(workspaceId); return true; });
  assert.deepEqual(result, { provider: "google", model: DEFAULT_GEMINI_MODEL, configured: true, authentication: "owner-google-api-key", hasOwnerKey: true, hasWorkspaceKey: true, credentialScope: "primary-owner" });
  assert.equal(environment.GEMINI_PROVIDER, "vercel");
  assert.deepEqual(queried, [owner]);
  assert.equal(JSON.stringify(result).includes("apiKey"), false);
});

test("without a saved primary-owner key the configured owner Gateway remains selected", async () => {
  const result = await resolvedGeminiConfiguration(owner, { OWNER_USER_ID: owner, GEMINI_PROVIDER: "vercel", VERCEL: "1" }, async workspaceId => { assert.equal(workspaceId, owner); return false; });
  assert.equal(result.provider, "vercel");
  assert.equal(result.authentication, "vercel-oidc");
  assert.equal(result.hasWorkspaceKey, false);
  assert.equal(result.configured, true);
});

test("a failed private credential lookup does not silently switch provider or fallback", async () => {
  const lookupFailure = new Error("Synthetic private store failure");
  let calls = 0;
  await assert.rejects(() => resolvedGeminiConfiguration(guest, { OWNER_USER_ID: owner, GEMINI_PROVIDER: "vercel", VERCEL: "1" }, async workspaceId => {
    assert.equal(workspaceId, guest); calls++; throw lookupFailure;
  }), error => error === lookupFailure);
  assert.equal(calls, 1);
});

test("missing or malformed workspace context never triggers any credential lookup", async () => {
  for (const workspaceId of [undefined, "", "   ", "not-a-uuid"]) {
    let calls = 0;
    await assert.rejects(() => resolvedGeminiConfiguration(workspaceId as string, { OWNER_USER_ID: owner, VERCEL: "1" }, async () => {
      calls++; throw new Error("Must not query without a private workspace");
    }), /private workspace is required/);
    assert.equal(calls, 0);
  }
});

test("guest without its own key cannot see or use owner credentials, env key, Gateway, or OIDC", async () => {
  const queried: string[] = [];
  const result = await resolvedGeminiConfiguration(guest, {
    OWNER_USER_ID: owner, GEMINI_PROVIDER: "vercel", VERCEL: "1",
    GEMINI_API_KEY: "synthetic-owner-direct-key", AI_GATEWAY_API_KEY: "synthetic-owner-gateway", VERCEL_OIDC_TOKEN: "synthetic-owner-identity",
  }, async workspaceId => { queried.push(workspaceId); return workspaceId === owner; });
  assert.deepEqual(queried, [guest]);
  assert.deepEqual(result, { provider: "google", model: DEFAULT_GEMINI_MODEL, configured: false, authentication: "google-api-key", hasOwnerKey: false, hasWorkspaceKey: false, credentialScope: "private-workspace" });
  assert.equal(JSON.stringify(result).includes("synthetic-owner"), false);
});

test("each guest resolves only its own private key even when owner and another guest have keys", async () => {
  const secondGuest = "00000000-0000-4000-8000-000000000003";
  for (const workspaceId of [guest, secondGuest]) {
    const queried: string[] = [];
    const result = await resolvedGeminiConfiguration(workspaceId, { OWNER_USER_ID: owner, GEMINI_PROVIDER: "vercel", VERCEL: "1" }, async id => { queried.push(id); return id === guest || id === owner; });
    assert.deepEqual(queried, [workspaceId]);
    assert.equal(result.configured, workspaceId === guest);
    assert.equal(result.provider, "google");
    assert.equal(result.credentialScope, "private-workspace");
  }
});
