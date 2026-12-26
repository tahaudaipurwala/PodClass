import { expect, test } from "@playwright/test";

// Real motion on: the bug this guards against was content that stayed invisible after a reload.
test.use({ reducedMotion: "no-preference", viewport: { width: 1440, height: 900 } });

const ROUTES = ["", "#/library", "#/live", "#/settings", "#/plan", "#/review", "#/agent", "#/claims", "#/my-voice", "#/podcasts"];

function watch(page: import("@playwright/test").Page) {
  const bad: string[] = [];
  page.on("pageerror", (e) => bad.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !/ECONNREFUSED|WebSocket|favicon|live-call|Failed to load resource: the server responded with a status of (404|502|503)/.test(m.text())) bad.push(`console: ${m.text()}`); });
  page.on("response", (r) => { if (r.status() >= 500 && r.status() !== 503 && !r.url().includes("/api/live-call")) bad.push(`HTTP ${r.status()} ${r.url()}`); });
  return bad;
}

for (const r of ROUTES) {
  test(`route "${r || "home"}" renders on load and after a hard reload`, async ({ page }) => {
    const bad = watch(page);
    await page.goto("/" + r);
    await expect(page.locator("main")).not.toBeEmpty();
    await page.reload();
    await expect(page.locator("main h1, main h2").first()).toBeVisible();
    await page.waitForTimeout(1200);
    const hidden = await page.evaluate(() => [...document.querySelectorAll("main *")].filter((el) => {
      const s = getComputedStyle(el); const rect = el.getBoundingClientRect();
      return !(el instanceof HTMLInputElement) && Number(s.opacity) === 0 && rect.top < innerHeight && rect.bottom > 0 && rect.width > 0 && !(el as HTMLElement).hidden;
    }).map((el) => el.tagName + "." + el.className).join(","));
    expect(hidden).toBe("");
    expect(bad).toEqual([]);
  });
}

test("home reloaded part-way down: scrolling back up shows everything", async ({ page }) => {
  const bad = watch(page);
  await page.goto("/");
  await page.waitForTimeout(800);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(600);
  await page.reload();
  await page.waitForTimeout(800);
  for (const y of [0, 600, 1400, 2400, 3400, 99999]) { await page.evaluate((v) => window.scrollTo(0, v), y); await page.waitForTimeout(250); }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(1500);
  const invisible = await page.evaluate(() => ["features", "how", "faq"].filter((id) => { const el = document.getElementById(id); return el === null || Number(getComputedStyle(el).opacity) < 1; }));
  expect(invisible).toEqual([]);
  expect(bad).toEqual([]);
});

test("storage and matchMedia failing does not blank the app", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get() { throw new Error("denied"); } });
    // @ts-expect-error simulate an old browser
    window.matchMedia = undefined;
  });
  await page.goto("/");
  await expect(page.locator("main")).not.toBeEmpty();
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
});
