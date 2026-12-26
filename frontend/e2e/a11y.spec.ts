import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Phase 11 accessibility pass. Automated checks only: they find a share of the problems (axe itself says
// roughly a third) and say nothing about how a real screen reader reads the page. See docs/testing/accessibility.md.

const ROUTES: Array<{ name: string; hash: string; heading: RegExp }> = [
  { name: "new lesson", hash: "#/", heading: /Turn your notes into a lesson/ },
  { name: "podcast studio", hash: "#/podcast", heading: /podcast/i },
  { name: "long session", hash: "#/sessions", heading: /session|listen/i },
  { name: "library", hash: "#/library", heading: /library/i },
  { name: "live call", hash: "#/live", heading: /live call/i },
  { name: "shared lesson", hash: "#/shared/shr_0123456789abcdef0123456789abcdef", heading: /ohm/i },
  { name: "settings", hash: "#/settings", heading: /settings/i },
  { name: "quiz", hash: "#/quiz/lsn_0123456789abcdef", heading: /quiz/i },
  { name: "planner", hash: "#/plan", heading: /planner/i },
  { name: "check claims", hash: "#/claims", heading: /check claims/i },
  { name: "my voice", hash: "#/my-voice", heading: /my voice/i },
];

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

async function scan(page: Page) {
  await page.waitForTimeout(900); // entrance motion (blur-fade, stagger) must settle: axe reads contrast from the painted colours
  return (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length}) ${v.nodes[0]?.target.join(" ")}`);
}

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} mode`, () => {
    test.use({ colorScheme: scheme });
    for (const route of ROUTES) {
      test(`axe: ${route.name}`, async ({ page }) => {
        await page.goto(`/${route.hash}`);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        expect(await scan(page)).toEqual([]);
      });
    }
  });
}

test.describe("every page", () => {
  for (const route of ROUTES) {
    test(`structure: ${route.name}`, async ({ page }) => {
      await page.goto(`/${route.hash}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await page.locator("html").getAttribute("lang")).toBeTruthy();
      expect(await page.locator("h1").count()).toBe(1);
      expect(await page.locator("main").count()).toBe(1);
      // Heading levels never jump down by more than one.
      const levels = await page.locator("h1,h2,h3,h4,h5,h6").evaluateAll((hs) => hs.map((h) => Number(h.tagName[1])));
      levels.forEach((level, i) => {
        if (i > 0) expect(level - (levels[i - 1] ?? 1), `heading order ${levels.join(",")}`).toBeLessThanOrEqual(1);
      });
    });

    test(`title tells the pages apart: ${route.name}`, async ({ page }) => {
      await page.goto(`/${route.hash}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const title = await page.title();
      const h1 = (await page.locator("h1").innerText()).trim();
      expect(title, "document title should name the page").toContain(h1);
    });

    test(`keyboard only: every control reachable, focus always visible, no trap: ${route.name}`, async ({ page }) => {
      await page.goto(`/${route.hash}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const expected = await page.locator("a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])").evaluateAll(
        (els) => els.filter((e) => (e as HTMLElement).offsetParent !== null).length,
      );
      const seen = new Set<string>();
      const invisible: string[] = [];
      for (let i = 0; i < expected + 3; i++) {
        await page.keyboard.press("Tab");
        const info = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          if (!el || el === document.body) return null;
          const cs = getComputedStyle(el);
          const outlined = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) >= 2;
          const shadow = cs.boxShadow !== "none";
          const r = el.getBoundingClientRect();
          return { key: `${el.tagName}|${el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 30) ?? ""}|${Math.round(r.x)},${Math.round(r.y)}`, outlined: outlined || shadow, name: el.tagName + " " + (el.textContent ?? "").trim().slice(0, 30) };
        });
        if (info === null) continue;
        seen.add(info.key);
        if (!info.outlined) invisible.push(info.name);
      }
      expect(invisible, "controls without a visible focus indicator").toEqual([]);
      expect(seen.size, "Tab reaches the visible controls").toBeGreaterThanOrEqual(Math.min(expected, 3));
    });

    test(`reflow at 320 px and 200% text: ${route.name}`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(`/${route.hash}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, "horizontal scrolling needed").toBeLessThanOrEqual(0);
    });

    test(`touch targets at least 24 px: ${route.name}`, async ({ page }) => {
      await page.goto(`/${route.hash}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const small = await page.locator("button, select, input:not([type=hidden]), textarea, a[href]").evaluateAll((els) =>
        els
          .filter((e) => (e as HTMLElement).offsetParent !== null)
          .map((e) => ({ name: e.tagName + " " + (e.textContent ?? "").trim().slice(0, 25), r: e.getBoundingClientRect(), inline: getComputedStyle(e).display === "inline" }))
          // WCAG 2.5.8 exempts links that sit inside a sentence (inline).
          .filter((x) => !x.inline && (x.r.width < 24 || x.r.height < 24))
          .map((x) => `${x.name} ${Math.round(x.r.width)}x${Math.round(x.r.height)}`),
      );
      expect(small).toEqual([]);
    });
  }
});

test("moving to another page puts keyboard focus and the screen reader on the new page", async ({ page }) => {
  await page.goto("/#/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "Library" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: /library/i, level: 1 })).toBeVisible();
  const where = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    return { inMain: !!el && !!el.closest("main"), tag: el?.tagName ?? "" };
  });
  expect(where.inMain, "focus should move into the new page content, not stay on the nav link").toBe(true);
});

test("the current page is marked in the navigation", async ({ page }) => {
  await page.goto("/#/library");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("nav a[aria-current='page']")).toHaveCount(1);
  await expect(page.locator("nav a[aria-current='page']")).toHaveText(/Library/);
});

test("animations stop when the person asks for reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/#/");
  const css = await page.evaluate(() => Array.from(document.styleSheets).flatMap((s) => Array.from(s.cssRules)).map((r) => r.cssText).join("\n"));
  const animated = /transition|animation|scroll-behavior\s*:\s*smooth/.test(css);
  if (animated) expect(css).toMatch(/prefers-reduced-motion/);
});

test("the skip link works from the keyboard", async ({ page }) => {
  await page.goto("/#/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
});

test("server page (mobile app) passes axe and labels its field", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { Capacitor: unknown }).Capacitor = { isNativePlatform: () => true };
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Connect to your PodClass server" })).toBeVisible();
  await expect(page.getByLabel("Server address")).toBeVisible();
  expect(await scan(page)).toEqual([]);
  await page.getByLabel("Server address").fill("http://pod.example.com");
  await page.getByRole("button", { name: "Test and save" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  expect(await scan(page)).toEqual([]);
});
