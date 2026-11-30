import test from "node:test";
import assert from "node:assert/strict";
import { ApiError } from "../lib/server/http";
import {
  decryptProviderCredential,
  encryptProviderCredential,
} from "../lib/server/credential-crypto";

const owner = "00000000-0000-4000-8000-000000000001";
const provider = "google-gemini";
const syntheticCredential = "AIza-synthetic-owner-key-never-sent-to-provider";
const syntheticEncryptionKey = Buffer.alloc(32, 0x42).toString("base64");

function withEncryptionKey(value: string | undefined, action: () => void) {
  const original = process.env.TOKEN_ENCRYPTION_KEY;
  if (value === undefined) delete process.env.TOKEN_ENCRYPTION_KEY;
  else process.env.TOKEN_ENCRYPTION_KEY = value;
  try { action(); }
  finally {
    if (original === undefined) delete process.env.TOKEN_ENCRYPTION_KEY;
    else process.env.TOKEN_ENCRYPTION_KEY = original;
  }
}

function unreadable(error: unknown) {
  assert.ok(error instanceof ApiError);
  assert.equal(error.status, 503);
  assert.equal(error.message, "The saved provider credential cannot be read. Remove it and reconnect securely.");
  assert.equal(error.message.includes(syntheticCredential), false);
  return true;
}

test("private credentials use randomized authenticated encryption with an exact round trip", () => {
  withEncryptionKey(syntheticEncryptionKey, () => {
    const first = encryptProviderCredential(syntheticCredential, owner, provider);
    const second = encryptProviderCredential(syntheticCredential, owner, provider);
    assert.notEqual(first, second);
    assert.equal(first.includes(syntheticCredential), false);
    const [iv, tag] = first.split(".");
    assert.equal(Buffer.from(iv, "base64url").length, 12);
    assert.equal(Buffer.from(tag, "base64url").length, 16);
    assert.equal(decryptProviderCredential(first, owner, provider), syntheticCredential);
    assert.equal(decryptProviderCredential(second, owner, provider), syntheticCredential);
  });
});

test("private credentials cannot be decrypted for a different owner or provider", () => {
  withEncryptionKey(syntheticEncryptionKey, () => {
    const encrypted = encryptProviderCredential(syntheticCredential, owner, provider);
    assert.throws(() => decryptProviderCredential(encrypted, "00000000-0000-4000-8000-000000000002", provider), unreadable);
    assert.throws(() => decryptProviderCredential(encrypted, owner, "different-provider"), unreadable);
  });
});

test("credential corruption and malformed ciphertext fail without reflecting secrets", () => {
  withEncryptionKey(syntheticEncryptionKey, () => {
    const encrypted = encryptProviderCredential(syntheticCredential, owner, provider);
    const parts = encrypted.split(".");
    const bytes = Buffer.from(parts[2], "base64url");
    bytes[0] ^= 1;
    parts[2] = bytes.toString("base64url");
    for (const value of [parts.join("."), syntheticCredential, "a.b.c", `${encrypted}.extra`, "x".repeat(2049)]) {
      assert.throws(() => decryptProviderCredential(value, owner, provider), unreadable);
    }
  });
});

test("missing or incorrectly sized server encryption keys fail closed", () => {
  for (const value of [undefined, "", "not-base64", Buffer.alloc(31).toString("base64"), Buffer.alloc(33).toString("base64")]) {
    withEncryptionKey(value, () => {
      const unavailable = (error: unknown) => error instanceof ApiError && error.status === 503 && /not configured/.test(error.message) && !error.message.includes(syntheticCredential);
      assert.throws(() => encryptProviderCredential(syntheticCredential, owner, provider), unavailable);
      assert.throws(() => decryptProviderCredential("a.b.c", owner, provider), unavailable);
    });
  }
});
