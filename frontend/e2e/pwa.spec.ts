import { expect, test } from "@playwright/test";

test.describe("installable app (PWA)", () => {
  test("manifest is valid and its icons load", async ({ page, request }) => {
    await page.goto("/");
    const href = await page.locator('link[rel="manifest"]').getAttribute("href");
    const manifestUrl = new URL(href ?? "", page.url()).href;
    const manifest = await (await request.get(manifestUrl)).json();
    expect(manifest.name).toBe("PodClass");
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBeTruthy();
    const sizes = (manifest.icons as Array<{ sizes: string; purpose: string }>).map((i) => `${i.sizes}/${i.purpose}`);
    expect(sizes).toEqual(expect.arrayContaining(["192x192/any", "512x512/any", "512x512/maskable"]));
    for (const icon of manifest.icons as Array<{ src: string }>) {
      const res = await request.get(new URL(icon.src, manifestUrl).href);
      expect(res.status(), icon.src).toBe(200);
      expect(res.headers()["content-type"]).toContain("image/png");
    }
  });

  test("Chromium reports no installability problems", async ({ page, context }) => {
    await page.goto("/");
    await page.evaluate(() => navigator.serviceWorker.ready);
    const cdp = await context.newCDPSession(page);
    const { installabilityErrors } = (await cdp.send("Page.getInstallabilityErrors")) as { installabilityErrors: Array<{ errorId: string }> };
    expect(installabilityErrors.map((e) => e.errorId)).toEqual([]);
  });

  test("the app opens offline from the saved shell, and the API is never saved", async ({ page, context }) => {
    await page.goto("/");
    await page.evaluate(() => navigator.serviceWorker.ready);
    // the worker takes control of this page after activation; reload so every file goes through it
    await page.reload();
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

    const cached = await page.evaluate(async () => {
      const names = await caches.keys();
      const urls: string[] = [];
      for (const name of names) for (const r of await (await caches.open(name)).keys()) urls.push(new URL(r.url).pathname);
      return { names, urls };
    });
    expect(cached.names.some((n) => n.startsWith("podclass-shell-"))).toBe(true);
    expect(cached.urls.some((u) => u.endsWith(".js"))).toBe(true);
    expect(cached.urls.filter((u) => u.includes("/api/"))).toEqual([]);

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole("link", { name: "PodClass home" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "You are offline" })).toBeVisible();
    await page.goto("/#/library");
    await expect(page.getByRole("heading", { level: 1, name: "Your library" })).toBeVisible();
    await context.setOffline(false);
    await expect(page.getByRole("status").filter({ hasText: "You are offline" })).toHaveCount(0);
  });
});
