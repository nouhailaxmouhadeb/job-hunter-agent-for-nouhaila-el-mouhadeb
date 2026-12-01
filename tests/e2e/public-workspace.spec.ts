import { test, expect, type Page } from "@playwright/test";
import { DEFAULT_PREFERENCES, type Job } from "../../lib/types";
import { getSourceDefinitions } from "../../lib/sources";

const posting: Job = {
  id: "00000000-0000-4000-8000-000000000001", title: "Public CRM internship fixture", company: "Synthetic employer",
  companyInitials: "SE", color: "#c1dec9", sector: "Hospitality", location: "Paris", country: "France",
  contract: "Internship", startDate: null, durationMonths: null, role: "CRM", description: "Synthetic public posting used only in this browser test.",
  source: "Lever", sourceUrl: "https://jobs.lever.co/example/fixture", postedAt: null,
  discoveredAt: "2026-11-20T11:00:00Z", lastVerifiedAt: "2026-11-20T11:00:00Z", status: "active", demo: false,
};

async function navigate(page: Page, name: string | RegExp) {
  const menu = page.getByRole("button", { name: "Open navigation", exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.locator(".sidebar").getByRole("button", { name, exact: true }).click();
}

async function publicWorkspace(page: Page, failDiscovery = false) {
  await page.route("**/api/session", route => route.fulfill({ json: { configured: true, user: null } }));
  await page.route("**/api/config", route => route.fulfill({ json: { demo: false, services: { database: true, gemini: false, gmail: false, collector: true } } }));
  await page.route("**/api/search/sources", route => route.fulfill({ json: { sources: getSourceDefinitions(), schedule: { configured: false, nextScheduledAt: "2026-11-26T11:00:00Z", note: "Synthetic schedule status." } } }));
  await page.route("**/api/discovery", route => route.fulfill(failDiscovery
    ? { status: 503, json: { error: "The live feed is temporarily unavailable." } }
    : { json: { jobs: [posting], runs: [], sources: getSourceDefinitions(), lastSearchAt: "2026-11-20T11:00:00Z", privateWorkspace: true } }));
}

test("configured public visitors see postings and sign-in gates without demo or CV data", async ({ page }) => {
  const privateRequests: string[] = [];
  page.on("request", request => { if (/\/api\/(cv|saved|jobs|applications|evaluate)(?:[/?]|$)/.test(request.url())) privateRequests.push(request.url()); });
  await publicWorkspace(page);
  await page.goto("/");
  await expect(page.getByText("Live job feed", { exact: true })).toBeVisible();
  await expect(page.locator("article.job-card")).toHaveCount(1);
  await expect(page.getByText("Demo workspace", { exact: true })).toHaveCount(0);
  await expect(page.locator(".score-pill")).toHaveText("Private");
  await page.getByRole("button", { name: `View details for ${posting.title}` }).click();
  const details = page.getByRole("dialog");
  await expect(details.getByRole("link", { name: "Original posting", exact: true })).toHaveAttribute("href", posting.sourceUrl!);
  await expect(details.getByText("Last verified:", { exact: false })).toBeVisible();
  await expect(details.getByRole("combobox", { name: "Tracking status" })).toHaveCount(0);
  await details.getByRole("button", { name: "Use my CV to prepare", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Make the search personal." })).toBeVisible();
  await page.getByRole("button", { name: "Close private workspace setup" }).click();
  await navigate(page, "Settings & connections");
  await expect(page.getByRole("heading", { name: "Connect your workspace", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save preferences", exact: true })).toBeDisabled();
  await navigate(page, "My profile & CV");
  await expect(page.getByRole("heading", { name: "Your CV. Your own job search." })).toBeVisible();
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  await navigate(page, /^Saved jobs/);
  await expect(page.getByRole("heading", { name: "A shortlist, just for you." })).toBeVisible();
  expect(privateRequests).toEqual([]);
  const width = await page.evaluate(() => ({ content: document.documentElement.scrollWidth, viewport: innerWidth }));
  expect(width.content).toBeLessThanOrEqual(width.viewport);
});

test("a failed configured discovery request stays empty instead of substituting demo jobs", async ({ page }) => {
  await publicWorkspace(page, true);
  await page.goto("/");
  await expect(page.getByRole("alert").filter({ hasText: "The live feed is temporarily unavailable." })).toBeVisible();
  await expect(page.locator("article.job-card")).toHaveCount(0);
  await expect(page.getByText("Demo workspace", { exact: true })).toHaveCount(0);
});

test("owner sees blocked automatic evaluations and a successful preference save retains queue warnings", async ({ page }) => {
  await publicWorkspace(page);
  await page.route("**/api/session", route => route.fulfill({ json: { configured: true, user: { id: "synthetic-owner", email: "owner@example.test" } } }));
  await page.route("**/api/config", route => route.fulfill({ json: { demo: false, services: { database: true, gemini: true, gmail: false, collector: true } } }));
  await page.route("**/api/ai/status", route => route.fulfill({ json: { liveChecked: true, notice: "Synthetic model access check succeeded without CV content." } }));
  await page.route("**/api/jobs", route => route.fulfill({ json: { jobs: [posting] } }));
  await page.route("**/api/saved", route => route.fulfill({ json: { saved: {} } }));
  await page.route("**/api/cv", route => route.fulfill({ json: { cv: null } }));
  await page.route("**/api/applications", route => route.fulfill({ json: { drafts: [] } }));
  await page.route("**/api/search/history", route => route.fulfill({ json: { runs: [] } }));
  await page.route("**/api/gmail/status", route => route.fulfill({ json: { connected: false } }));
  await page.route("**/api/evaluate/pending", route => route.fulfill({ json: { items: [{ job_id: posting.id, status: "blocked", attempts: 0, last_error: "Synthetic provider access blocked.", next_attempt_at: posting.discoveredAt, updated_at: posting.discoveredAt }], counts: { blocked: 1 }, boundedTo: 500 } }));
  await page.route("**/api/preferences", route => route.fulfill({ json: route.request().method() === "PUT" ? { preferences: DEFAULT_PREFERENCES, queuedEvaluations: 0, warning: "Synthetic preferences saved, but queue is temporarily unavailable." } : { preferences: DEFAULT_PREFERENCES } }));
  await page.goto("/");
  await expect(page.getByText("Private workspace", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Automatic evaluation status" })).toContainText("Synthetic provider access blocked.");
  await expect(page.getByRole("button", { name: "Resume blocked evaluations", exact: true })).toBeVisible();
  await navigate(page, "Settings & connections");
  await page.getByRole("button", { name: "Save preferences", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Synthetic preferences saved, but queue is temporarily unavailable." })).toBeVisible();
  await page.getByRole("button", { name: "Test AI connection", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Synthetic model access check succeeded without CV content." })).toBeVisible();
});
