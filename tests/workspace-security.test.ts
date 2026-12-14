import test from "node:test";
import assert from "node:assert/strict";
import { activeGuestAccount, guestIdentity, isManagedGuest, isPrimaryOwner, ownedDocumentPath, type WorkspaceAccount } from "../lib/workspace-policy";
import { guestSignupFingerprint } from "../lib/server/guest-rate-limit";
import { ApiError } from "../lib/server/http";

const ownerId = "00000000-0000-4000-8000-000000000001";
const guestA = "00000000-0000-4000-8000-000000000002";
const guestB = "00000000-0000-4000-8000-000000000003";
const now = Date.parse("2030-01-01T12:00:00Z");
const valid: WorkspaceAccount = { user_id: guestA, kind: "guest", expires_at: "2030-01-08T12:00:00Z", deletion_started_at: null };
const guest = { id: guestA, email: `guest-${guestA}@guest.job-hunter.invalid`, app_metadata: { workspace_kind: "guest" } };
const configuredOwner = { OWNER_USER_ID: ownerId, OWNER_EMAIL: "owner@example.test" };

test("owner privilege requires the configured id and email together", () => {
  assert.equal(isPrimaryOwner({ id: ownerId, email: "OWNER@example.test" }, configuredOwner), true);
  for (const user of [guest, { id: guestA, email: "owner@example.test" }, { id: ownerId, email: "other@example.test" }, { id: ownerId }])
    assert.equal(isPrimaryOwner(user, configuredOwner), false);
  assert.equal(isPrimaryOwner({ id: ownerId, email: "owner@example.test" }, {}), false);
});

test("a guest receives only its own active account, with no synthetic email disclosed", () => {
  assert.deepEqual(guestIdentity(guest, valid, now), { id: guestA, email: null, kind: "guest", expiresAt: valid.expires_at });
  assert.equal(guestIdentity({ ...guest, id: guestB, email: `guest-${guestB}@guest.job-hunter.invalid` }, valid, now), null);
  assert.equal(guestIdentity(guest, null, now), null);
  assert.equal(guestIdentity(guest, { ...valid, kind: "owner", expires_at: null }, now), null);
});

test("expired, deleting, malformed or unregistered workspaces never qualify", () => {
  for (const row of [
    null, { ...valid, expires_at: null }, { ...valid, expires_at: "not a date" },
    { ...valid, expires_at: new Date(now).toISOString() }, { ...valid, expires_at: new Date(now - 1).toISOString() },
    { ...valid, deletion_started_at: new Date(now - 1).toISOString() }, { ...valid, user_id: guestB },
  ]) assert.equal(activeGuestAccount(row, guestA, now), false);
  assert.equal(activeGuestAccount(valid, "not-a-uuid", now), false);
});

test("client user_metadata cannot establish a trusted guest identity", () => {
  assert.equal(isManagedGuest({ ...guest, app_metadata: {} }), false);
  const untrusted = { id: guestA, email: guest.email, user_metadata: { workspace_kind: "guest" } };
  assert.equal(guestIdentity(untrusted, valid, now), null);
  assert.equal(guestIdentity({ ...guest, email: "person@example.test" }, valid, now), null);
  assert.equal(guestIdentity({ ...guest, app_metadata: { workspace_kind: "owner" } }, valid, now), null);
});

test("provider-assigned Auth UUID stays distinct from a server-owned reservation", () => {
  const assigned = { ...guest, app_metadata: { workspace_kind: "guest", guest_reservation_id: guestB }, email: `guest-${guestB}@guest.job-hunter.invalid` };
  assert.deepEqual(guestIdentity(assigned, valid, now), { id: guestA, email: null, kind: "guest", expiresAt: valid.expires_at });
  assert.equal(guestIdentity({ ...assigned, app_metadata: { workspace_kind: "guest", guest_reservation_id: "malformed" } }, valid, now), null);
  assert.equal(guestIdentity({ ...assigned, email: guest.email }, valid, now), null);
  assert.equal(guestIdentity({ ...assigned, id: guestB }, valid, now), null);
});

test("deletion path validation excludes another user's files and traversal", () => {
  assert.equal(ownedDocumentPath(guestA, `${guestA}/${ownerId}/reviewed-cv.pdf`), true);
  for (const path of [
    `${guestB}/${ownerId}/cv.pdf`, `${guestA}/../cv.pdf`, `${guestA}/${ownerId}/../cv.pdf`,
    `${guestA}/${ownerId}/..`, `${guestA}/${ownerId}/`, `${guestA}/${ownerId}/nested/cv.pdf`,
    `${guestA}/${ownerId}/bad\\name.pdf`, `${guestA}/${ownerId}/bad\nname.pdf`,
  ]) assert.equal(ownedDocumentPath(guestA, path), false);
});

test("signup counters receive only a domain separated HMAC of Vercel's trusted address", () => {
  const environment = { VERCEL: "1", NODE_ENV: "production", TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 0x52).toString("base64") };
  const request = (trusted: string, spoofed = "198.51.100.2") => new Request("https://jobs.example/api/workspace/start", { headers: { "x-vercel-forwarded-for": trusted, "x-forwarded-for": spoofed } });
  const first = guestSignupFingerprint(request("203.0.113.1"), environment);
  assert.match(first, /^[a-f0-9]{64}$/);
  assert.equal(first.includes("203.0.113.1"), false);
  assert.equal(first, guestSignupFingerprint(request("203.0.113.1", "192.0.2.2"), environment));
  assert.notEqual(first, guestSignupFingerprint(request("203.0.113.2"), environment));
  assert.notEqual(first, guestSignupFingerprint(request("203.0.113.1"), { ...environment, TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 0x53).toString("base64") }));
});

test("spoofed forwarding chains, missing trusted IP and other production hosts fail closed", () => {
  const environment = { VERCEL: "1", NODE_ENV: "production", TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 0x52).toString("base64") };
  const unavailable = (error: unknown) => error instanceof ApiError && error.status === 503;
  for (const value of ["", "203.0.113.1, 198.51.100.1", "arbitrary-input", "1.1.1.1\tother"])
    assert.throws(() => guestSignupFingerprint(new Request("https://jobs.example", { headers: { "x-vercel-forwarded-for": value, "x-forwarded-for": "203.0.113.1" } }), environment), unavailable);
  assert.throws(() => guestSignupFingerprint(new Request("https://jobs.example"), { ...environment, VERCEL: undefined }), unavailable);
  assert.throws(() => guestSignupFingerprint(new Request("https://jobs.example"), { ...environment, TOKEN_ENCRYPTION_KEY: undefined }), unavailable);
});
