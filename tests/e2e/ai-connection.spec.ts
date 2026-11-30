import { test, expect } from "@playwright/test";
import { DEFAULT_PREFERENCES } from "../../lib/types";

test("owner saves and removes a private AI key without reflecting it in page content or URLs", async ({ page }) => {
  let saved = false;
  let savedPayload: unknown;
  const secret = `AIza${"synthetic-only-key".repeat(3)}`;
  const urls: string[] = [];
  page.on("request", request => urls.push(request.url()));
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    if (path === "/api/ai/credentials") {
      if (method === "POST") { savedPayload = route.request().postDataJSON(); saved = true; }
      if (method === "DELETE") saved = false;
      return route.fulfill({ json: { hasOwnerKey: saved, message: saved ? "Synthetic private connection saved." : "Synthetic private connection removed." } });
    }
    if (path === "/api/ai/status") return route.fulfill({ json: {
      hasOwnerKey: saved, configured: true, provider: saved ? "google" : "vercel",
      model: saved ? "gemini-3.1-flash-lite" : "google/gemini-3.1-flash-lite",
      liveChecked: method === "POST", notice: "Synthetic model access check. No CV sent.",
    } });
    const payloads: Record<string, unknown> = {
      "/api/session": { configured: true, user: { id: "synthetic-owner", email: "owner@example.test" } },
      "/api/config": { demo: false, services: { database: true, gemini: true, gmail: false, collector: true } },
      "/api/jobs": { jobs: [] }, "/api/saved": { saved: {} }, "/api/cv": { cv: null },
      "/api/preferences": { preferences: DEFAULT_PREFERENCES }, "/api/applications": { drafts: [] },
      "/api/search/history": { runs: [] }, "/api/gmail/status": { connected: false },
      "/api/evaluate/pending": { items: [], counts: {}, boundedTo: 500 },
    };
    return route.fulfill({ json: payloads[path] || {} });
  });
  await page.goto("/");
  const menu = page.getByRole("button", { name: "Open navigation", exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.locator(".sidebar").getByRole("button", { name: "Settings & connections", exact: true }).click();
  const input = page.getByLabel("Google AI Studio API key", { exact: true });
  await expect(input).toHaveAttribute("type", "password");
  await input.fill(secret);
  await page.getByRole("button", { name: "Save private key", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Synthetic private connection saved." })).toBeVisible();
  await expect(input).toHaveValue("");
  await expect(page.getByText("Private Google key saved · Direct Gemini selected.", { exact: false })).toBeVisible();
  expect(savedPayload).toEqual({ apiKey: secret });
  expect(urls.every(url => !url.includes(secret))).toBe(true);
  await expect(page.locator("body")).not.toContainText(secret);
  await page.getByRole("button", { name: "Test AI connection", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Synthetic model access check. No CV sent." })).toBeVisible();
  await page.getByRole("button", { name: "Remove private key", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Synthetic private connection removed." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove private key", exact: true })).toHaveCount(0);
});
