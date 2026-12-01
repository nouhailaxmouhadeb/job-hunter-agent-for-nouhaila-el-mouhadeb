import { test, expect, type Page } from "@playwright/test";
import { DEFAULT_PREFERENCES, type ApplicationDraft, type Job } from "../../lib/types";
import { getSourceDefinitions } from "../../lib/sources";

const job: Job = {
  id: "00000000-0000-4000-8000-000000000091", title: "Synthetic CRM internship", company: "Synthetic employer",
  companyInitials: "SE", color: "#b0f1cf", sector: "Hospitality", location: "Paris", country: "France", contract: "Internship",
  startDate: null, durationMonths: null, role: "CRM", description: "A synthetic posting for browser approval checks only.",
  source: "Lever", sourceUrl: "https://jobs.lever.co/example/fixture", applicationUrl: "https://jobs.lever.co/example/fixture",
  postedAt: null, discoveredAt: "2026-11-26T12:00:00Z", lastVerifiedAt: null, status: "active", demo: false,
};
const initialDraft: ApplicationDraft = {
  id: "00000000-0000-4000-8000-000000000092", jobId: job.id, language: "en", status: "draft", createdAt: job.discoveredAt,
  recipient: "recruitment@example.test", recipientSource: "Verified manually against the synthetic posting.",
  subject: "Synthetic CRM application", body: "Dear recruitment team,\nPlease find my reviewed application attached.",
  coverLetter: "A separate synthetic cover letter for testing only.", attachmentPaths: ["synthetic-owner/synthetic-cv/source.pdf"],
};

async function ownerWorkspace(page: Page, demoPosting = false, guest = false) {
  let draft = structuredClone(initialDraft);
  const sendingRequests: string[] = [];
  const savingRequests: string[] = [];
  const gmailRequests: string[] = [];
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.startsWith("/api/gmail/")) gmailRequests.push(path);
    const payload: Record<string, unknown> = {
      "/api/session": { configured: true, user: { id: guest ? "synthetic-guest" : "synthetic-owner", email: guest ? null : "owner@example.test", kind: guest ? "guest" : "owner" } },
      "/api/config": { demo: false, services: { database: true, gemini: true, gmail: false, collector: true } },
      "/api/jobs": { jobs: [{ ...job, demo: demoPosting }] },
      "/api/saved": { saved: { [job.id]: "preparing" } },
      "/api/preferences": { preferences: DEFAULT_PREFERENCES },
      "/api/cv": { cv: null },
      "/api/search/history": { runs: [] },
      "/api/search/sources": { sources: getSourceDefinitions(), schedule: { configured: false } },
      "/api/evaluate/pending": { items: [], counts: {}, boundedTo: 500 },
      "/api/gmail/status": { connected: guest, configured: guest },
    };
    if (path === "/api/applications") return route.fulfill({ json: { drafts: [draft] } });
    if (/\/api\/applications\/[^/]+\/(?:approve|send)$/.test(path)) {
      sendingRequests.push(path);
      return route.fulfill({ status: 409, json: { error: "This browser test must never approve or send through Gmail API." } });
    }
    if (path === `/api/applications/${draft.id}` && route.request().method() === "PATCH") {
      savingRequests.push(path);
      draft = { ...draft, ...route.request().postDataJSON(), status: "draft" };
      return route.fulfill({ json: { draft } });
    }
    return route.fulfill({ json: payload[path] ?? {} });
  });
  await page.goto("/");
  const menu = page.getByRole("button", { name: "Open navigation", exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.locator(".sidebar").getByRole("button", { name: /^Applications/ }).click();
  await page.getByRole("button", { name: "Resume draft", exact: true }).click();
  return { sendingRequests, savingRequests, gmailRequests, currentDraft: () => draft };
}

test("Gmail web compose needs an exact saved review and never sends or marks an application sent", async ({ page, context }) => {
  const state = await ownerWorkspace(page);
  const composer = page.getByRole("dialog", { name: "Prepare your application" });
  const approve = composer.getByRole("button", { name: "Approve for Gmail draft", exact: true });
  const reviewed = composer.getByRole("checkbox", { name: /I have reviewed the recipient/ });
  await expect(approve).toBeDisabled();
  await expect(composer.getByText("Manually attach your downloaded CV and cover letter in Gmail.", { exact: true })).toBeVisible();
  await expect(composer.locator('a[href^="/api/cv/download?path="]')).toHaveAttribute("href", `/api/cv/download?path=${encodeURIComponent(initialDraft.attachmentPaths[0])}`);
  await expect(composer.getByRole("button", { name: "Download reviewed cover letter", exact: true })).toBeVisible();
  await expect(composer.getByRole("button", { name: "Send approved application", exact: true })).toHaveCount(0);
  await reviewed.check();
  await approve.click();
  const open = composer.getByRole("link", { name: "Open reviewed draft in Gmail", exact: true });
  const url = new URL((await open.getAttribute("href"))!);
  expect(url.origin).toBe("https://mail.google.com");
  expect(url.searchParams.get("to")).toBe(initialDraft.recipient);
  expect(url.searchParams.get("su")).toBe(initialDraft.subject);
  expect(url.searchParams.get("body")).toBe(initialDraft.body);
  expect(url.href).not.toContain("synthetic-owner");
  // Exercise the local click state without navigating to Google or opening a real draft.
  await open.evaluate(element => element.addEventListener("click", event => event.preventDefault(), { once: true, capture: true }));
  await open.click();
  await expect(composer.getByRole("status")).toContainText("Opening a draft leaves application tracking unchanged");
  expect(context.pages()).toHaveLength(1);
  expect(state.currentDraft().status).toBe("draft");
  expect(state.sendingRequests).toEqual([]);

  await composer.getByLabel("Subject", { exact: true }).fill("New reviewed subject");
  await expect(open).toHaveCount(0);
  await expect(approve).toBeDisabled();
  await expect(reviewed).not.toBeChecked();
  await composer.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(approve).toBeDisabled();
  await reviewed.check();
  await approve.click();
  expect(new URL((await open.getAttribute("href"))!).searchParams.get("su")).toBe("New reviewed subject");
  expect(state.savingRequests).toHaveLength(1);
  expect(state.sendingRequests).toEqual([]);

  await composer.getByLabel("Recipient email", { exact: true }).fill("");
  await composer.getByRole("button", { name: "Save draft", exact: true }).click();
  await reviewed.check();
  await expect(approve).toBeDisabled();
  await expect(open).toHaveCount(0);
  await expect(composer.getByRole("link", { name: "Open application page" })).toHaveAttribute("href", job.applicationUrl!);
});

test("a demonstration posting cannot expose Gmail approval even in a configured owner workspace", async ({ page }) => {
  const state = await ownerWorkspace(page, true);
  const composer = page.getByRole("dialog", { name: "Prepare your application" });
  await expect(composer.getByRole("heading", { name: "Your story deserves verified facts." })).toBeVisible();
  await expect(composer.getByRole("button", { name: "Approve for Gmail draft", exact: true })).toHaveCount(0);
  await expect(composer.getByRole("link", { name: "Open reviewed draft in Gmail", exact: true })).toHaveCount(0);
  expect(state.sendingRequests).toEqual([]);
});


test("guest application drafts use reviewed Gmail web compose without consulting owner Gmail", async ({ page }) => {
  const state = await ownerWorkspace(page, false, true);
  const composer = page.getByRole("dialog", { name: "Prepare your application" });
  await expect(composer.getByRole("button", { name: "Send approved application", exact: true })).toHaveCount(0);
  await expect(composer.getByRole("button", { name: "Approve contents", exact: true })).toHaveCount(0);
  await expect(composer).not.toContainText("Nouhaila_El_Mouhadeb_Cover_Letter");
  await composer.getByRole("checkbox", { name: /I have reviewed the recipient/ }).check();
  await composer.getByRole("button", { name: "Approve for Gmail draft", exact: true }).click();
  await expect(composer.getByRole("link", { name: "Open reviewed draft in Gmail", exact: true })).toHaveAttribute("href", /^https:\/\/mail.google.com\//);
  expect(state.gmailRequests).toEqual([]);
  expect(state.sendingRequests).toEqual([]);
  expect(state.currentDraft().status).toBe("draft");
});
