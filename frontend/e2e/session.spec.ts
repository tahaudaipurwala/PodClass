import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const NOTES = "Voltage pushes current through a resistance. Ohm's law says V = I R.";

async function noHorizontalScroll(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
}

async function startSession(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "More" }).click(); // "Long session" lives in the More panel
  await page.getByRole("link", { name: "Long session" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "A long listening session" })).toBeVisible();
  await page.getByLabel("Notes for the session").fill(NOTES);
  await page.getByLabel("Length (minutes)").fill("20");
  await page.getByRole("button", { name: "Plan my session" }).click();
  await expect(page).toHaveURL(/#\/session\/ses_[0-9a-f]{16}$/);
  await expect(page.getByRole("heading", { level: 1, name: "Ohm's law in three parts" })).toBeVisible();
}

test.describe("long listening session and library", () => {
  test("plan, listen, gate the next part, bookmark, resume after reload, find in library, delete", async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (e) => problems.push(String(e)));
    page.on("console", (m) => m.type() === "error" && problems.push(m.text()));

    await startSession(page);
    const parts = page.getByRole("region", { name: "Parts" });
    await expect(parts.getByText(/Ready/).first()).toBeVisible();
    // The server writes only one part ahead of the listener: part 3 is not offered yet.
    await expect(page.getByRole("button", { name: "Play part 3 from the start" })).toHaveCount(0);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

    await page.getByRole("button", { name: "Listen to the lesson" }).click();
    await expect(page.getByRole("status", { name: "Player status" })).toContainText("Part 1 of");

    // Moving to part 2 opens part 3 on the server.
    await expect(page.getByRole("button", { name: "Play part 2 from the start" })).toBeVisible();
    await page.getByRole("button", { name: "Play part 2 from the start" }).click();
    await expect(page.getByRole("status", { name: "Player status" })).toContainText("Part 2 of");
    await expect(page.getByRole("button", { name: "Play part 3 from the start" })).toBeVisible();

    // Bookmark this place, then pause so the place is saved.
    await page.getByLabel("Note (optional)").fill("resistance");
    await page.getByRole("button", { name: /Bookmark this place/ }).click();
    await expect(page.getByRole("button", { name: /^Part 2 · .* — resistance$/ })).toBeVisible();
    await page.getByRole("button", { name: "Pause" }).click();

    // After a reload the place is offered again and the bookmark is still there.
    await page.reload();
    await expect(page.getByRole("button", { name: /^Part 2 · .* — resistance$/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Continue from part 2/ })).toBeVisible();
    await page.getByRole("button", { name: /Continue from part 2/ }).click();
    await expect(page.getByRole("status", { name: "Player status" })).toContainText("Part 2 of");

    // Library: the session is listed, as something to continue, and can be deleted after asking.
    await page.getByRole("link", { name: "Library", exact: true }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: "Your library" })).toBeVisible();
    const cont = page.getByRole("region", { name: "Continue listening" });
    await expect(cont.getByRole("link", { name: "Ohm's law in three parts" })).toBeVisible();
    await expect(cont.getByText(/1 bookmark/)).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

    await page.getByLabel("Search titles").fill("zzz");
    await expect(page.getByText("Nothing matches.")).toBeVisible();
    await page.getByLabel("Search titles").fill("ohm");
    const all = page.getByRole("region", { name: "All items" });
    await expect(all.getByRole("link", { name: "Ohm's law in three parts" })).toBeVisible();

    await all.getByRole("button", { name: "Delete Ohm's law in three parts" }).click();
    await all.getByRole("button", { name: "Yes, delete" }).click();
    await expect(all.getByRole("link", { name: "Ohm's law in three parts" })).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test("fits a 360 px phone screen", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await startSession(page);
    expect(await noHorizontalScroll(page)).toBe(true);
    await page.getByRole("link", { name: "Library", exact: true }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: "Your library" })).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
  });
});
