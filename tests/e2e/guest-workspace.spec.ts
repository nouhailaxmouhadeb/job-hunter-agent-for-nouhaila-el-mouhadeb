import { expect, test, type Page } from "@playwright/test";
import { DEFAULT_PREFERENCES, type CVProfile, type Job } from "../../lib/types";
import { getSourceDefinitions } from "../../lib/sources";

const posting: Job = {
  id: "00000000-0000-4000-8000-000000000081", title: "Synthetic shared CRM internship", company: "Fixture employer",
  companyInitials: "FE", color: "#b0f1cf", sector: "Hospitality", location: "Paris", country: "France",
  contract: "Internship", startDate: null, durationMonths: null, role: "CRM", description: "Synthetic shared posting for browser tests only.",
  source: "Lever", sourceUrl: "https://jobs.lever.co/example/fixture", postedAt: null,
  discoveredAt: "2026-12-01T08:00:00Z", lastVerifiedAt: null, status: "active", demo: false,
};
const candidateCV: CVProfile = {
  id: "00000000-0000-4000-8000-000000000083", fileName: "Synthetic_Visitor_CV.pdf", text: "Synthetic visitor. Spreadsheet reporting.",
  facts: { education: [], experience: ["Synthetic visitor internship"], skills: ["Spreadsheet reporting"], languages: [] },
  verified: false, uploadedAt: "2026-12-01T10:00:00Z",
};

async function navigate(page: Page, name: string | RegExp) {
  const menu = page.getByRole("button", { name: "Open navigation", exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.locator(".sidebar").getByRole("button", { name, exact: true }).click();
}

async function fixture(page: Page, options: { active?: boolean; rejectStart?: boolean; rejectUpload?: boolean; delayInitialCV?: boolean; initialCV?: CVProfile; originals?: Pick<CVProfile, "id" | "fileName" | "uploadedAt">[] } = {}) {
  let active = Boolean(options.active);
  let cv: CVProfile | null = options.initialCV ? structuredClone(options.initialCV) : null;
  let originals = structuredClone(options.originals || []);
  let releaseInitialCV = () => {};
  const initialCVGate = new Promise<void>(resolve => { releaseInitialCV = resolve; });
  let cvLoads = 0;
  const state = { initialCVWaiting: false, releaseInitialCV, starts: 0, uploads: 0, deletes: 0, cvDeletions: [] as string[], verified: false, privateRequestsBeforeStart: [] as string[], gmailRequests: [] as string[] };
  await page.route("**/api/**", async route => {
    const request = route.request(), path = new URL(request.url()).pathname, method = request.method();
    const user = { id: "00000000-0000-4000-8000-000000000082", email: null, kind: "guest", expiresAt: "2026-12-08T10:00:00Z" };
    if (path === "/api/workspace/start") {
      state.starts++;
      if (options.rejectStart) return route.fulfill({ status: 429, json: { error: "The guest pilot is full. Please try again later." } });
      active = true;
      return route.fulfill({ json: { started: true, configured: true, user } });
    }
    if (path === "/api/workspace" && method === "DELETE") {
      expect(request.postDataJSON()).toEqual({ confirmation: "DELETE" }); state.deletes++; active = false; cv = null;
      return route.fulfill({ json: { ok: true } });
    }
    if (/^\/api\/(?:cv|jobs|saved|applications|evaluate)(?:\/|$)/.test(path) && !active) state.privateRequestsBeforeStart.push(path);
    if (path.startsWith("/api/gmail/")) state.gmailRequests.push(path);
    if (path === "/api/cv") {
      if (method === "GET" && ++cvLoads === 1 && options.delayInitialCV) {
        const initial = { cv: structuredClone(cv), originals: structuredClone(originals), queuedEvaluations: 0 };
        state.initialCVWaiting = true;
        await initialCVGate;
        return route.fulfill({ json: initial });
      }
      if (method === "POST") {
        state.uploads++;
        if (options.rejectUpload) return route.fulfill({ status: 409, json: { error: "Guest spaces can keep up to 2 original CV files. Delete an unused CV before uploading another." } });
        expect(request.headers()["content-type"]).toContain("multipart/form-data"); cv = structuredClone(candidateCV);
        originals.push({ id: cv.id, fileName: cv.fileName, uploadedAt: cv.uploadedAt });
      }
      if (method === "PUT") { expect(request.postDataJSON().id).toBe(candidateCV.id); state.verified = true; cv = { ...candidateCV, verified: true }; }
      if (method === "DELETE") {
        const body = request.postDataJSON(); expect(body.confirmation).toBe("DELETE"); state.cvDeletions.push(body.id);
        originals = originals.filter(item => item.id !== body.id);
        if (cv?.id === body.id) cv = null;
      }
      return route.fulfill({ json: { cv, originals, queuedEvaluations: 1 } });
    }
    const payloads: Record<string, unknown> = {
      "/api/session": { configured: true, user: active ? user : null },
      // Deliberately configured owner services must not expose direct Gmail to guests.
      "/api/config": { demo: false, services: { database: true, gemini: true, gmail: true, collector: true } },
      "/api/discovery": { jobs: [posting], runs: [], sources: getSourceDefinitions(), lastSearchAt: posting.discoveredAt },
      "/api/jobs": { jobs: [{ ...posting, id: "00000000-0000-4000-8000-000000000084" }] },
      "/api/saved": { saved: {} }, "/api/applications": { drafts: [] },
      "/api/preferences": { preferences: DEFAULT_PREFERENCES }, "/api/search/history": { runs: [] },
      "/api/search/sources": { sources: getSourceDefinitions(), schedule: { configured: false } },
      "/api/evaluate/pending": { items: [], counts: {}, boundedTo: 500 },
      "/api/ai/status": { hasOwnerKey: false, hasWorkspaceKey: false, configured: false, credentialScope: "private-workspace" },
    };
    return route.fulfill({ json: payloads[path] ?? {} });
  });
  return state;
}

test("a visitor reviews privacy, opens a separate workspace, uploads and approves their own CV", async ({ page }) => {
  const state = await fixture(page);
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  await page.goto("/");
  await page.locator(".topbar").getByRole("button", { name: "Use my CV", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Make the search personal." });
  await expect(dialog).toContainText("7 days of inactivity");
  await expect(dialog).toContainText("this browser’s cookies");
  await expect(dialog).toContainText("Your own Gemini key");
  expect(state.starts).toBe(0);
  await page.keyboard.press("Escape"); await expect(dialog).toHaveCount(0);
  await navigate(page, "My profile & CV");
  await page.getByRole("region", { name: "Private workspace sign-in required" }).getByRole("button", { name: "Use my CV", exact: true }).click();
  await page.getByRole("button", { name: "Start private workspace", exact: true }).click();
  await expect(page).toHaveURL(/\?section=profile/);
  await expect(page.getByText("Your private guest workspace", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "No CV uploaded yet", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Choose a file", exact: true })).toBeEnabled();
  await expect(page.locator("body")).not.toContainText("Welcome back, Nouhaila");
  await expect(page.locator("body")).not.toContainText("La Mamounia");
  await expect(page.locator("body")).not.toContainText("INSEEC");
  await expect(page.locator("body")).not.toContainText("guest.job-hunter.invalid");
  await page.locator('input[type="file"]').setInputFiles({ name: candidateCV.fileName, mimeType: "application/pdf", buffer: Buffer.from("%PDF-synthetic-fixture-only") });
  await expect(page.getByLabel("Skills", { exact: true })).toHaveValue("Spreadsheet reporting");
  await page.getByRole("checkbox", { name: /I checked these facts against my CV/ }).check();
  await page.getByRole("button", { name: "Approve verified facts", exact: true }).click();
  await expect(page.getByText("Facts reviewed and approved", { exact: true })).toBeVisible();
  expect(state.starts).toBe(1); expect(state.uploads).toBe(1); expect(state.verified).toBe(true);
  expect(state.privateRequestsBeforeStart).toEqual([]);
  await navigate(page, "Overview");
  await expect(page.locator("article.job-card")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: posting.title, exact: true })).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Welcome back, Nouhaila");
  const width = await page.evaluate(() => ({ content: document.documentElement.scrollWidth, viewport: innerWidth }));
  expect(width.content).toBeLessThanOrEqual(width.viewport); expect(errors).toEqual([]);
});

test("a blocked guest start shows an error without granting CV access", async ({ page }) => {
  const state = await fixture(page, { rejectStart: true });
  await page.goto("/");
  await page.locator(".topbar").getByRole("button", { name: "Use my CV", exact: true }).click();
  await page.getByRole("button", { name: "Start private workspace", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "The guest pilot is full" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start private workspace", exact: true })).toBeEnabled();
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  expect(state.privateRequestsBeforeStart).toEqual([]);
});

test("guest settings use a personal AI key, hide owner Gmail, and delete only after confirmation", async ({ page }) => {
  const state = await fixture(page, { active: true });
  await page.goto("/?section=settings");
  await expect(page.getByRole("region", { name: "Private AI connection" })).toContainText("Add your own Google AI Studio key");
  await expect(page.getByRole("button", { name: "Connect Gmail", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Test AI connection", exact: true })).toBeEnabled();
  expect(state.gmailRequests).toEqual([]);
  page.once("dialog", dialog => dialog.dismiss());
  await page.getByRole("button", { name: "Delete my workspace", exact: true }).click();
  expect(state.deletes).toBe(0);
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Delete my workspace", exact: true }).click();
  await expect(page.getByText("Live job feed", { exact: true })).toBeVisible();
  expect(state.deletes).toBe(1);
  expect(state.gmailRequests).toEqual([]);
});

test("guest CV upload limits are visible and a rejected upload preserves the empty profile", async ({ page }) => {
  const state = await fixture(page, { active: true, rejectUpload: true });
  await page.goto("/?section=profile");
  await expect(page.getByText("Your private guest workspace", { exact: true })).toBeVisible();
  await expect(page.locator("body")).toContainText("up to 2 original CV files");
  await page.locator('input[type="file"]').setInputFiles({ name: "limit_fixture.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-synthetic-fixture-only") });
  await expect(page.getByRole("alert").filter({ hasText: "Delete an unused CV" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "No CV uploaded yet", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Choose a file", exact: true })).toBeEnabled();
  expect(state.uploads).toBe(1);
});

test("a guest can delete an older unused original while keeping their current CV", async ({ page }) => {
  const older = { id: "00000000-0000-4000-8000-000000000085", fileName: "Older_synthetic_original.docx", uploadedAt: "2026-11-30T10:00:00Z" };
  const state = await fixture(page, { active: true, initialCV: candidateCV, originals: [candidateCV, older] });
  await page.goto("/?section=profile");
  await expect(page.getByRole("heading", { name: "Your stored originals · 2/2", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: `Review original ${older.fileName}`, exact: true })).toHaveAttribute("href", `/api/cv/download?id=${older.id}`);
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: `Delete original ${older.fileName}`, exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your stored originals · 1/2", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: `Delete original ${older.fileName}`, exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Skills", { exact: true })).toHaveValue("Spreadsheet reporting");
  expect(state.cvDeletions).toEqual([older.id]);
});


test("profile editing waits for the initial private CV read before accepting an upload", async ({ page }) => {
  const state = await fixture(page, { active: true, delayInitialCV: true });
  try {
    await page.goto("/?section=profile");
    await expect.poll(() => state.initialCVWaiting).toBe(true);
    await expect(page.getByRole("button", { name: "Choose a file", exact: true })).toHaveCount(0);
    await expect(page.getByRole("status", { name: "Loading private profile", exact: true })).toBeVisible();
    state.releaseInitialCV();
    await expect(page.getByRole("button", { name: "Choose a file", exact: true })).toBeEnabled();
    await page.locator('input[type="file"]').setInputFiles({ name: candidateCV.fileName, mimeType: "application/pdf", buffer: Buffer.from("%PDF-synthetic-fixture-only") });
    await expect(page.getByLabel("Skills", { exact: true })).toHaveValue("Spreadsheet reporting");
    await page.getByRole("checkbox", { name: /I checked these facts against my CV/ }).check();
    await page.getByRole("button", { name: "Approve verified facts", exact: true }).click();
    await expect(page.getByText("Facts reviewed and approved", { exact: true })).toBeVisible();
    expect(state.uploads).toBe(1);
    expect(state.verified).toBe(true);
  } finally { state.releaseInitialCV(); }
});
