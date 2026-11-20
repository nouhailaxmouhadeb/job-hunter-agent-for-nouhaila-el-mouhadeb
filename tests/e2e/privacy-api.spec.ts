import { test, expect } from "@playwright/test";

test("demo cannot delete or download a private CV through the API", async ({
  request,
  baseURL,
}) => {
  const configuration = await (await request.get("/api/config")).json();
  test.skip(
    !configuration.demo,
    "This intentionally unauthenticated check only runs against an unconfigured demo.",
  );
  const deletion = await request.delete("/api/cv", {
    headers: { origin: new URL(baseURL!).origin },
    data: {
      id: "00000000-0000-4000-8000-000000000001",
      confirmation: "DELETE",
    },
  });
  expect(deletion.status()).toBe(503);
  expect((await deletion.json()).deleted).toBeUndefined();
  const download = await request.get(
    "/api/cv/download?id=00000000-0000-4000-8000-000000000001",
  );
  expect(download.status()).toBe(503);
  expect(download.headers().location).toBeUndefined();
});

test("private API responses cannot be stored by a shared cache", async ({
  request,
}) => {
  const session = await request.get("/api/session");
  expect(session.headers()["cache-control"]).toContain("private");
  expect(session.headers()["cache-control"]).toContain("no-store");
});
