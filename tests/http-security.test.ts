import test from "node:test";
import assert from "node:assert/strict";
import {
  ApiError,
  assertSameOrigin,
  jsonError,
  readJson,
} from "../lib/server/http";

test("private writes reject cross-origin and missing-origin requests", () => {
  const previous = process.env.APP_URL;
  process.env.APP_URL = "https://job-hunter.example";
  try {
    assert.throws(
      () => assertSameOrigin(new Request("https://job-hunter.example/api/cv")),
      /performed from the application/,
    );
    assert.throws(
      () =>
        assertSameOrigin(
          new Request("https://job-hunter.example/api/cv", {
            headers: { origin: "https://attacker.example" },
          }),
        ),
      /performed from the application/,
    );
    assert.doesNotThrow(() =>
      assertSameOrigin(
        new Request("https://job-hunter.example/api/cv", {
          headers: { origin: "https://job-hunter.example" },
        }),
      ),
    );
  } finally {
    if (previous === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = previous;
  }
});

test("error responses disclose only intentional user-facing errors", async () => {
  const unexpected = jsonError(
    new Error("secret refresh token should never be returned"),
  );
  assert.equal(unexpected.status, 500);
  assert.equal(
    JSON.stringify(await unexpected.json()).includes("secret refresh token"),
    false,
  );
  const expected = jsonError(new ApiError(401, "Sign in first."));
  assert.equal(expected.status, 401);
  assert.deepEqual(await expected.json(), { error: "Sign in first." });
});

test("JSON body limits apply even when content-length is absent", async () => {
  await assert.rejects(
    readJson(
      new Request("https://job-hunter.example/api/preferences", {
        method: "POST",
        body: JSON.stringify({ text: "x".repeat(100) }),
      }),
      10,
    ),
    /too large/,
  );
  await assert.rejects(
    readJson(
      new Request("https://job-hunter.example/api/preferences", {
        method: "POST",
        body: "not json",
      }),
    ),
    /Invalid JSON/,
  );
});
