import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_GEMINI_MODEL,
  resolvedGeminiConfiguration,
} from "../lib/server/ai-config";

const owner = "00000000-0000-4000-8000-000000000001";

test("an explicitly saved owner key selects direct Google without mutating server settings", async () => {
  const environment = Object.freeze({ OWNER_USER_ID: ` ${owner} `, GEMINI_PROVIDER: "vercel", VERCEL: "1", GEMINI_MODEL: `google/${DEFAULT_GEMINI_MODEL}` });
  let calls = 0;
  const result = await resolvedGeminiConfiguration(environment, async ownerId => {
    calls++;
    assert.equal(ownerId, owner);
    return true;
  });
  assert.deepEqual(result, { provider: "google", model: DEFAULT_GEMINI_MODEL, configured: true, authentication: "owner-google-api-key", hasOwnerKey: true });
  assert.equal(environment.GEMINI_PROVIDER, "vercel");
  assert.equal(calls, 1);
  assert.equal(JSON.stringify(result).includes("apiKey"), false);
});

test("without a saved owner key the configured Gateway remains selected", async () => {
  const result = await resolvedGeminiConfiguration({ OWNER_USER_ID: owner, GEMINI_PROVIDER: "vercel", VERCEL: "1" }, async ownerId => {
    assert.equal(ownerId, owner);
    return false;
  });
  assert.deepEqual(result, { provider: "vercel", model: `google/${DEFAULT_GEMINI_MODEL}`, configured: true, authentication: "vercel-oidc", hasOwnerKey: false });
});

test("a failed private credential lookup does not silently switch provider or fallback", async () => {
  const lookupFailure = new Error("Synthetic private store failure");
  let calls = 0;
  await assert.rejects(() => resolvedGeminiConfiguration({ OWNER_USER_ID: owner, GEMINI_PROVIDER: "vercel", VERCEL: "1" }, async () => {
    calls++;
    throw lookupFailure;
  }), error => error === lookupFailure);
  assert.equal(calls, 1);
});

test("an unconfigured owner never triggers a private credential lookup", async () => {
  for (const environment of [{}, { OWNER_USER_ID: "   " }]) {
    let calls = 0;
    const result = await resolvedGeminiConfiguration(environment, async () => {
      calls++;
      throw new Error("Must not query without an owner");
    });
    assert.equal(calls, 0);
    assert.equal(result.hasOwnerKey, false);
    assert.equal(result.configured, false);
  }
});
