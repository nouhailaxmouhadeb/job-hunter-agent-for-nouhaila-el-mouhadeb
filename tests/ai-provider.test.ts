import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { ApiError } from "../lib/server/http";
import {
  AI_MAX_OUTPUT_TOKENS,
  DEFAULT_GEMINI_MODEL,
  gatewayBearerToken,
  geminiConfiguration,
} from "../lib/server/ai-config";
import { generateJSON as scopedGenerateJSON } from "../lib/server/gemini";
import { syntheticGeminiDependencies, SYNTHETIC_GUEST_ID, SYNTHETIC_OWNER_ID } from "./helpers/gemini";

let syntheticEnvironment: Partial<NodeJS.ProcessEnv> = {};
function withEnvironment(values: Record<string, string | undefined>) {
  const previous = syntheticEnvironment;
  syntheticEnvironment = { OWNER_USER_ID: SYNTHETIC_OWNER_ID, ...values };
  return () => { syntheticEnvironment = previous; };
}
function generateJSON<T>(instruction: string, data: unknown, schema: z.ZodType<T>, options: { maxOutputTokens?: number } = {}) {
  return scopedGenerateJSON(instruction, data, schema, { ...options, credentialWorkspaceId: SYNTHETIC_OWNER_ID }, syntheticGeminiDependencies(syntheticEnvironment));
}
const fakeEnvironment = { GEMINI_PROVIDER: "vercel", GEMINI_MODEL: DEFAULT_GEMINI_MODEL, AI_GATEWAY_API_KEY: "test-gateway-key-never-sent", GEMINI_API_KEY: undefined };

test("Provider selection preserves direct keys and recognizes a deployed OIDC runtime without inventing credits", () => {
  assert.equal(geminiConfiguration({ GEMINI_API_KEY: "test-key", VERCEL: "1" }).provider, "google");
  assert.deepEqual(geminiConfiguration({ VERCEL: "1" }), { provider: "vercel", model: `google/${DEFAULT_GEMINI_MODEL}`, configured: true, authentication: "vercel-oidc" });
  assert.equal(geminiConfiguration({}).configured, false);
  assert.equal(geminiConfiguration({ GEMINI_PROVIDER: "google", VERCEL: "1" }).configured, false);
  assert.equal(geminiConfiguration({ GEMINI_PROVIDER: "vercel", GEMINI_API_KEY: "test-google-key" }).configured, false);
});

test("Only Gemini models and valid explicit transports can be selected", () => {
  assert.throws(() => geminiConfiguration({ GEMINI_PROVIDER: "unknown" }), /google or vercel/);
  for (const model of ["openai/gpt-6.2-sol", "../arbitrary", "gemini-3.1-flash-lite?api_key=x"]) {
    assert.throws(() => geminiConfiguration({ GEMINI_PROVIDER: "vercel", GEMINI_MODEL: model }), /identifier/);
  }
  assert.equal(geminiConfiguration({ GEMINI_MODEL: `google/${DEFAULT_GEMINI_MODEL}`, GEMINI_API_KEY: "test-key" }).model, DEFAULT_GEMINI_MODEL);
});

test("OIDC is obtained at use time on every request and is never returned by configuration", async () => {
  let invocation = 0;
  const obtain = async () => `fake-request-token-${++invocation}`;
  assert.equal(await gatewayBearerToken({}, obtain), "fake-request-token-1");
  assert.equal(await gatewayBearerToken({}, obtain), "fake-request-token-2");
  assert.equal(invocation, 2);
  await assert.rejects(() => gatewayBearerToken({}, async () => { throw new Error("No runtime token"); }), /authentication is unavailable/);
});

test("Gateway request uses Gemini, bounded output, JSON mode, and no tools", async () => {
  const restore = withEnvironment(fakeEnvironment), fetchBefore = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (input, init) => {
    calls++;
    assert.equal(input, "https://ai-gateway.vercel.sh/v1/chat/completions");
    const payload = JSON.parse(String(init?.body));
    assert.equal(payload.model, `google/${DEFAULT_GEMINI_MODEL}`);
    assert.equal(payload.max_tokens, AI_MAX_OUTPUT_TOKENS);
    assert.deepEqual(payload.response_format, { type: "json_object" });
    assert.equal(payload.tools, undefined);
    assert.match(payload.messages[0].content, /B2 is not fluent/);
    return new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: '{"ok":true}' } }] }), { status: 200 });
  };
  try { assert.deepEqual(await generateJSON("Return {ok:boolean}", { example: "Only synthetic test data" }, z.object({ ok: z.boolean() })), { ok: true }); assert.equal(calls, 1); }
  finally { globalThis.fetch = fetchBefore; restore(); }
});

test("Insufficient Gateway credits fail clearly without fallback, retries, or a fabricated result", async () => {
  const restore = withEnvironment(fakeEnvironment), fetchBefore = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response(JSON.stringify({ error: { type: "insufficient_funds", message: "Not echoed" } }), { status: 402 }); };
  try {
    await assert.rejects(() => generateJSON("Return JSON", {}, z.object({})), error => error instanceof ApiError && error.status === 402 && /No credits were purchased/.test(error.message));
    assert.equal(calls, 1);
  } finally { globalThis.fetch = fetchBefore; restore(); }
});

test("A synthetic readiness call has a small output ceiling and cannot raise the global maximum", async () => {
  const restore = withEnvironment(fakeEnvironment), fetchBefore = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (_input, init) => {
    calls++;
    const payload = JSON.parse(String(init?.body));
    assert.equal(payload.max_tokens, 128);
    assert.deepEqual(JSON.parse(payload.messages[1].content), { purpose: "synthetic-readiness-check", candidateDataIncluded: false });
    return new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: '{"ready":true}' } }] }), { status: 200 });
  };
  try {
    assert.deepEqual(await generateJSON("Return readiness only", { purpose: "synthetic-readiness-check", candidateDataIncluded: false }, z.object({ ready: z.literal(true) }), { maxOutputTokens: 128 }), { ready: true });
    await assert.rejects(() => generateJSON("Return JSON", {}, z.object({}), { maxOutputTokens: AI_MAX_OUTPUT_TOKENS + 1 }), /output limit/);
    assert.equal(calls, 1);
  } finally { globalThis.fetch = fetchBefore; restore(); }
});

test("Account verification is a setup requirement, not a successful AI connection", async () => {
  const restore = withEnvironment(fakeEnvironment), fetchBefore = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: { type: "customer_verification_required" } }), { status: 403 });
  try { await assert.rejects(() => generateJSON("Return JSON", {}, z.object({})), /requires account\/payment verification/); }
  finally { globalThis.fetch = fetchBefore; restore(); }
});

test("Oversized prompts are rejected before sending any request", async () => {
  const restore = withEnvironment(fakeEnvironment), fetchBefore = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("Must not run"); };
  try {
    await assert.rejects(() => generateJSON("Return JSON", { source: "x".repeat(160_000) }, z.object({})), error => error instanceof ApiError && error.status === 413);
    assert.equal(calls, 0);
  } finally { globalThis.fetch = fetchBefore; restore(); }
});

test("Truncated and structurally invalid responses never become saved evaluations", async () => {
  const restore = withEnvironment(fakeEnvironment), fetchBefore = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ finish_reason: "length", message: { content: '{"ok":true}' } }] }), { status: 200 });
    await assert.rejects(() => generateJSON("Return JSON", {}, z.object({ ok: z.boolean() })), /incomplete evaluation/);
    globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: '{"ok":"invented"}' } }] }), { status: 200 });
    await assert.rejects(() => generateJSON("Return JSON", {}, z.object({ ok: z.boolean() })), /invalid structured/);
  } finally { globalThis.fetch = fetchBefore; restore(); }
});

test("Google direct backend retains provider authentication and uses the stable Gemini model", async () => {
  const restore = withEnvironment({ GEMINI_PROVIDER: "google", GEMINI_MODEL: DEFAULT_GEMINI_MODEL, GEMINI_API_KEY: "test-direct-key-never-sent" }), fetchBefore = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    assert.equal(input, `https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_GEMINI_MODEL}:generateContent`);
    const payload = JSON.parse(String(init?.body));
    assert.equal(payload.generationConfig.maxOutputTokens, AI_MAX_OUTPUT_TOKENS);
    assert.deepEqual(payload.generationConfig.thinkingConfig, { thinkingLevel: "minimal" });
    assert.equal(new Headers(init?.headers).get("x-goog-api-key"), "test-direct-key-never-sent");
    return new Response(JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: '{"ok":true}' }] } }] }), { status: 200 });
  };
  try { assert.deepEqual(await generateJSON("Return JSON", {}, z.object({ ok: z.boolean() })), { ok: true }); }
  finally { globalThis.fetch = fetchBefore; restore(); }
});

test("guest without its own key never invokes owner key, Gateway, OIDC, or a provider request", async () => {
  const fetchBefore = globalThis.fetch;
  const environment = { OWNER_USER_ID: SYNTHETIC_OWNER_ID, GEMINI_PROVIDER: "vercel", VERCEL: "1", GEMINI_API_KEY: "synthetic-root-key", AI_GATEWAY_API_KEY: "synthetic-root-gateway", VERCEL_OIDC_TOKEN: "synthetic-root-oidc" };
  const dependencies = syntheticGeminiDependencies(environment, new Map([[SYNTHETIC_OWNER_ID, "synthetic-owner-saved-key"]]));
  let requests = 0, privateReads = 0, gatewayReads = 0, environmentReads = 0;
  dependencies.privateKey = async () => { privateReads++; throw new Error("No credential should be read"); };
  dependencies.gatewayToken = async () => { gatewayReads++; throw new Error("Guest must not use root Gateway"); };
  dependencies.environmentKey = () => { environmentReads++; return environment.GEMINI_API_KEY; };
  globalThis.fetch = async () => { requests++; throw new Error("No provider call permitted"); };
  try {
    await assert.rejects(() => scopedGenerateJSON("Return JSON", {}, z.object({}), { credentialWorkspaceId: SYNTHETIC_GUEST_ID }, dependencies), /Add your own Google AI Studio key/);
    assert.deepEqual([requests, privateReads, gatewayReads, environmentReads], [0, 0, 0, 0]);
  } finally { globalThis.fetch = fetchBefore; }
});

test("guest uses only its own saved key and a failed own request never falls back to root credentials", async () => {
  const fetchBefore = globalThis.fetch;
  const guestKey = "synthetic-guest-key-only", ownerKey = "synthetic-owner-key-forbidden";
  const dependencies = syntheticGeminiDependencies({ OWNER_USER_ID: SYNTHETIC_OWNER_ID, GEMINI_PROVIDER: "vercel", VERCEL: "1", GEMINI_API_KEY: ownerKey, AI_GATEWAY_API_KEY: ownerKey }, new Map([[SYNTHETIC_GUEST_ID, guestKey], [SYNTHETIC_OWNER_ID, ownerKey]]));
  let calls = 0, gatewayReads = 0, environmentReads = 0;
  dependencies.gatewayToken = async () => { gatewayReads++; return ownerKey; };
  dependencies.environmentKey = () => { environmentReads++; return ownerKey; };
  globalThis.fetch = async (input, init) => {
    calls++;
    assert.match(String(input), /^https:\/\/generativelanguage\.googleapis\.com\//);
    assert.equal(new Headers(init?.headers).get("x-goog-api-key"), guestKey);
    return new Response(JSON.stringify({ error: { message: ownerKey } }), { status: 403 });
  };
  try {
    await assert.rejects(() => scopedGenerateJSON("Return JSON", {}, z.object({}), { credentialWorkspaceId: SYNTHETIC_GUEST_ID }, dependencies), error => error instanceof ApiError && /Google Gemini authorization failed/.test(error.message) && !error.message.includes(ownerKey));
    assert.deepEqual([calls, gatewayReads, environmentReads], [1, 0, 0]);
  } finally { globalThis.fetch = fetchBefore; }
});

test("omitted workspace context is rejected before resolving configuration or reading credentials", async () => {
  const dependencies = syntheticGeminiDependencies();
  let lookups = 0;
  dependencies.configuration = async () => { lookups++; throw new Error("No configuration lookup allowed"); };
  await assert.rejects(() => scopedGenerateJSON("Return JSON", {}, z.object({}), undefined as never, dependencies), /private workspace is required/);
  assert.equal(lookups, 0);
});
