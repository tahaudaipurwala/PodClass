import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.use({ reducedMotion: "no-preference" });

test("with motion on: blocks rise in and settle fully visible, the nav pill glides to the clicked tab, and the page passes axe once settled", async ({ page }) => {
  await page.goto("/#/podcast");
  await expect(page.getByRole("heading", { level: 1, name: /podcast/i })).toBeVisible();
  // while entering, something is still animating; after it settles everything is fully opaque and unblurred
  await page.waitForTimeout(1100);
  const settled = await page.evaluate(() => {
    const bad: string[] = [];
    for (const el of Array.from(document.querySelectorAll("main > div, main > div > *"))) {
      const cs = getComputedStyle(el);
      if (cs.opacity !== "1" || (cs.filter !== "none" && cs.filter !== "blur(0px)")) bad.push(`${el.tagName}.${(el as HTMLElement).className}: ${cs.opacity} ${cs.filter}`);
    }
    return bad;
  });
  expect(settled).toEqual([]);

  // exactly one pill, on the current tab; clicking another tab moves the same pill there
  await expect(page.locator(".nav-pill")).toHaveCount(1);
  const podcastBox = await page.locator(".nav-pill").boundingBox();
  await page.getByRole("link", { name: "Library" }).click();
  await expect(page.getByRole("link", { name: "Library" })).toHaveAttribute("aria-current", "page");
  await page.waitForTimeout(700);
  await expect(page.locator(".nav-pill")).toHaveCount(1);
  const libraryBox = await page.locator(".nav-pill").boundingBox();
  expect(Math.abs((libraryBox?.x ?? 0) - (podcastBox?.x ?? 0))).toBeGreaterThan(40);
  const linkBox = await page.getByRole("link", { name: "Library" }).boundingBox();
  expect(Math.abs((libraryBox?.x ?? 0) - (linkBox?.x ?? 0))).toBeLessThan(3); // the pill sits on its tab

  await page.goto("/#/podcast");
  await page.waitForTimeout(1100);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("primary buttons are at least 44px tall and show a focus ring from the keyboard", async ({ page }) => {
  await page.goto("/#/podcast");
  await page.getByLabel("Notes for the podcast").fill("A battery stores energy.");
  const write = page.getByRole("button", { name: "Write the podcast" });
  expect((await write.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  for (let i = 0; i < 60 && !(await write.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("Tab");
  const outline = await write.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).toBe("solid");
});

test("Ctrl+K opens the command palette, typing filters, Enter goes there, Escape closes", async ({ page }) => {
  await page.goto("/#/podcast");
  await page.getByRole("button", { name: "Got it" }).click({ timeout: 2000 }).catch(() => undefined);
  await page.keyboard.press("Control+k");
  const box = page.getByRole("combobox", { name: "Search places" });
  await expect(box).toBeFocused();
  await box.fill("live");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/live$/);
  await expect(box).toBeHidden();
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog", { name: "Go to" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Go to" })).toBeHidden();
});

test("home page: the bento is visible with its numbers, passes axe, and does not overflow a 360 px phone", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Got it" }).click().catch(() => undefined);
  const bento = page.getByRole("region", { name: "One set of notes, every way to learn" });
  await bento.scrollIntoViewIfNeeded();
  await expect(bento.getByRole("heading", { name: "From notes to a class" })).toBeVisible();
  await page.waitForTimeout(1800);
  expect(await bento.locator(".stats dd").first().textContent()).toMatch(/^\d+$/);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.setViewportSize({ width: 360, height: 780 });
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
