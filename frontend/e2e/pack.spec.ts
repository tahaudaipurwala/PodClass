import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// The mock server has no concept-map or review endpoints, so the pack is made from the lesson alone and says so.
test("study pack: opens from a finished lesson, downloads a PowerPoint, prints to a PDF that holds the lesson text", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Your notes").fill("Explain Ohm's law in simple words please.");
  await page.getByLabel("Level").selectOption("school");
  await page.getByRole("button", { name: "Create lesson" }).click();
  await expect(page.getByText("Lesson ready")).toBeVisible();
  await page.getByRole("link", { name: /Study pack/ }).click();
  await expect(page).toHaveURL(/#\/pack\/lsn_/);
  await expect(page.getByRole("heading", { level: 1, name: "Study pack" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 3, name: "Part 1" })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("missing");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download PowerPoint" }).click()]);
  expect(download.suggestedFilename()).toMatch(/study-pack\.pptx$/);
  const dir = mkdtempSync(join(tmpdir(), "pack-"));
  const file = join(dir, "pack.pptx");
  await download.saveAs(file);

  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("button", { name: "Refresh" })).toBeHidden();
  const pdf = join(dir, "pack.pdf");
  writeFileSync(pdf, await page.pdf({ format: "A4" }));
  const text = execFileSync("pdftotext", [pdf, "-"]).toString();
  expect(text).toContain("Part 1");
  expect(text).not.toContain("Refresh");
  expect(text).not.toContain("Podcast studio"); // the menu is not printed
  if (process.env["PACK_KEEP"]) {
    writeFileSync(join(process.env["PACK_KEEP"], "e2e.pptx"), (await import("node:fs")).readFileSync(file));
    writeFileSync(join(process.env["PACK_KEEP"], "e2e.pdf"), (await import("node:fs")).readFileSync(pdf));
  }
});
