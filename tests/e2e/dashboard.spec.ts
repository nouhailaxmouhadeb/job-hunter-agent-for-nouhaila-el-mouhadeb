import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";

async function navigate(page: Page, name: string | RegExp) {
  const mobileMenu = page.getByRole("button", {
    name: "Open navigation",
    exact: true,
  });
  if (await mobileMenu.isVisible()) await mobileMenu.click();
  await page
    .locator(".sidebar")
    .getByRole("button", { name, exact: true })
    .click();
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Demo workspace", { exact: true })).toBeVisible();
  await expect(page.locator("article.job-card")).toHaveCount(6);
});

test("sample data is explicit, responsive, and free of runtime errors", async ({
  page,
}, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await expect(
    page.getByText(
      "Fictional jobs & illustrative scores. No searches or emails are running.",
    ),
  ).toBeAttached();
  await expect(
    page.locator(".job-source").getByText("FICTIONAL SAMPLE", { exact: true }),
  ).toHaveCount(6);
  const dimensions = await page.evaluate(() => ({
    width: window.innerWidth,
    content: document.documentElement.scrollWidth,
  }));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.width);
  await page.screenshot({
    path: `/tmp/nouhaila-dashboard-${testInfo.project.name}.png`,
    fullPage: true,
  });
  if (!process.env.CI) {
    mkdirSync("docs/screenshots", { recursive: true });
    await page.screenshot({ path: `docs/screenshots/dashboard-${testInfo.project.name}.png`, fullPage: true });
  }
  expect(errors).toEqual([]);
});

test("filters by text, city, source and score, then resets", async ({
  page,
}) => {
  const search = page.getByRole("textbox", {
    name: "Search jobs or companies",
  });
  await search.fill("The Palmera");
  await expect(page.locator("article.job-card")).toHaveCount(1);
  await expect(
    page.getByRole("heading", {
      name: "Digital Marketing & Analytics Intern",
      exact: true,
    }),
  ).toBeVisible();
  await search.fill("");
  await page.getByRole("button", { name: "Dubai", exact: true }).click();
  await expect(page.locator("article.job-card")).toHaveCount(3);
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Source", exact: true })
    .selectOption("Bayt");
  await expect(page.locator("article.job-card")).toHaveCount(2);
  await page.getByRole("slider").fill("8");
  await expect(page.locator("article.job-card")).toHaveCount(1);
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page.locator("article.job-card")).toHaveCount(6);
  await page
    .getByRole("combobox", { name: "Role", exact: true })
    .selectOption("Paid media");
  await expect(page.locator("article.job-card")).toHaveCount(1);
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await search.fill("no-such-opportunity");
  await expect(
    page.getByRole("heading", { name: "No opportunities with these filters." }),
  ).toBeVisible();
});

test("saved jobs persist and can be removed", async ({ page }) => {
  await page
    .getByRole("button", {
      name: "Save CRM & Lifecycle Marketing Intern",
      exact: true,
    })
    .click();
  await navigate(page, /^Saved jobs/);
  await expect(page.locator("article.job-card")).toHaveCount(1);
  await page.reload();
  await expect(page.locator("article.job-card")).toHaveCount(1);
  await expect(
    page.getByRole("heading", {
      name: "CRM & Lifecycle Marketing Intern",
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: "Unsave CRM & Lifecycle Marketing Intern",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("heading", { name: "A good find deserves a bookmark." }),
  ).toBeVisible();
});

test("job details expose unknowns and prevent demo generation or sending", async ({
  page,
}) => {
  await page
    .getByRole("button", {
      name: "View details for CRM & Lifecycle Marketing Intern",
      exact: true,
    })
    .click();
  const detail = page.getByRole("dialog", {
    name: "CRM & Lifecycle Marketing Intern",
  });
  await expect(detail).toBeVisible();
  await expect(
    detail.getByText(
      "Fictional company and posting. Score and skills are illustrative, not based on your CV.",
    ),
  ).toBeVisible();
  await expect(
    detail.getByRole("heading", { name: "Not evidenced in the CV" }),
  ).toBeVisible();
  await expect(
    detail.getByRole("heading", { name: "Information still unknown" }),
  ).toBeVisible();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    expect(await detail.evaluate(element => element.contains(document.activeElement))).toBe(true);
  }
  expect(await page.locator("body").evaluate(element => element.style.overflow)).toBe("hidden");
  await detail.getByText("Transparent scoring rubric", { exact: true }).click();
  await expect(
    detail.getByText("Unknown dimensions make the score provisional.", {
      exact: false,
    }),
  ).toBeVisible();
  await detail
    .getByRole("button", { name: "Prepare application", exact: true })
    .click();
  const composer = page.getByRole("dialog");
  await expect(
    composer.getByRole("heading", {
      name: "Your story deserves verified facts.",
    }),
  ).toBeVisible();
  await expect(
    composer.getByText(
      "No cover letter has been generated and no email will be sent.",
      { exact: false },
    ),
  ).toBeVisible();
  await expect(
    composer.getByRole("button", {
      name: "Generate application materials",
      exact: true,
    }),
  ).toHaveCount(0);
  await expect(
    composer.getByRole("button", { name: "Send application", exact: true }),
  ).toHaveCount(0);
});

test("CV uploads remain disabled and scheduling remains honest in demo", async ({
  page,
}) => {
  await navigate(page, "My profile & CV");
  await expect(
    page.getByText("Connect your private workspace to upload a CV.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Choose a file", exact: true }),
  ).toBeDisabled();
  await navigate(page, "Search activity");
  await expect(page.getByText("Not configured", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "No searches have run yet." }),
  ).toBeVisible();
  await expect(page.getByText("APEC", { exact: true })).toBeVisible();
  await expect(page.getByText("Restricted", { exact: true })).toBeVisible();
  await expect(page.getByText("08:00", { exact: true })).toBeVisible();
  await expect(page.getByText("20:00", { exact: true })).toBeVisible();
});

test("import form explains permission and cannot import private data in demo", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Import a job", exact: true }).click();
  const dialog = page.getByRole("dialog", {
    name: "Found something promising?",
  });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Import opportunity", exact: true }),
  ).toBeDisabled();
  await expect(
    dialog
      .getByRole("combobox", { name: "Source", exact: true })
      .getByRole("option", { name: "APEC", exact: true }),
  ).toBeDisabled();
  await expect(
    dialog.getByText(
      "Connect your private workspace in Settings before importing real posting data.",
      { exact: true },
    ),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("preferences can be edited locally without activating services", async ({
  page,
}) => {
  await navigate(page, "Settings & connections");
  await expect(
    page.getByRole("heading", { name: "A search with direction." }),
  ).toBeVisible();
  await page.getByRole("spinbutton", { name: "Duration in months" }).fill("5");
  await page
    .getByRole("button", { name: "Save preferences", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "Demo preferences updated in this browser. Live searches are not enabled.",
  );
  await page.reload();
  await expect(page.getByRole("spinbutton", { name: "Duration in months" })).toHaveValue("5");
  const dimensions = await page.evaluate(() => ({
    width: window.innerWidth,
    content: document.documentElement.scrollWidth,
  }));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.width);
});

test("main views fit narrow phones, tablets and desktop widths", async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  test.skip(testInfo.project.name !== "desktop", "Viewport sweep runs once with desktop Chromium.");
  for (const width of [320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const view of ["Overview", "My profile & CV", "Search activity", "Settings & connections"]) {
      await navigate(page, view);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const dimensions = await page.evaluate(() => ({ width: window.innerWidth, content: document.documentElement.scrollWidth }));
      expect(dimensions.content, `${view} should fit ${width}px`).toBeLessThanOrEqual(dimensions.width);
    }
  }
});
