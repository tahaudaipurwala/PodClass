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

test.describe("saving a lesson for offline", () => {
  test("save, go offline, open the lesson from this device and hear it", async ({ page, context }) => {
    const problems: string[] = [];
    page.on("pageerror", (e) => problems.push(String(e)));

    await page.goto("/");
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

    await page.getByLabel("Your notes").fill("Explain Ohm's law in simple words please.");
    await page.getByLabel("Level").selectOption("school");
    await page.getByRole("button", { name: "Create lesson" }).click();
    await expect(page).toHaveURL(/#\/lesson\/lsn_[0-9a-f]{16}$/);
    await expect(page.getByText("Lesson ready")).toBeVisible();
    const lessonUrl = page.url();

    await page.getByRole("button", { name: "Save for offline" }).click();
    await expect(page.getByText("Saved on this device.")).toBeVisible();

    // Everything the person saved is in the audio cache; the shell cache still has no API data.
    const caches = await page.evaluate(async () => {
      const out: Record<string, string[]> = {};
      for (const n of await window.caches.keys()) out[n] = (await (await window.caches.open(n)).keys()).map((r) => new URL(r.url).pathname);
      return out;
    });
    expect(caches["podclass-offline-audio-v1"]?.every((p) => /^\/api\/v1\/audio\/[0-9a-f]{64}\.wav$/.test(p))).toBe(true);
    expect(caches["podclass-offline-audio-v1"]?.length).toBeGreaterThan(0);
    const shell = Object.entries(caches).filter(([n]) => n.startsWith("podclass-shell-")).flatMap(([, v]) => v);
    expect(shell.filter((p) => p.includes("/api/"))).toEqual([]);

    // No server: the lesson, its text and its sound come from this device.
    await context.setOffline(true);
    await page.goto(lessonUrl);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ohm's law");
    await expect(page.getByText("You are listening to the copy saved on this device.")).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(3);

    // The saved file answers Range requests (the audio element seeks with them).
    const ranged = await page.evaluate(async () => {
      const key = (await (await window.caches.open("podclass-offline-audio-v1")).keys())[0]!.url;
      const res = await fetch(key, { headers: { Range: "bytes=10-19" } });
      return { status: res.status, range: res.headers.get("content-range"), length: (await res.arrayBuffer()).byteLength };
    });
    expect(ranged.status).toBe(206);
    expect(ranged.range).toMatch(/^bytes 10-19\/\d+$/);
    expect(ranged.length).toBe(10);

    await page.getByRole("button", { name: "Listen to the lesson" }).click();
    const player = page.getByRole("status", { name: "Player status" });
    await expect(player).toContainText("Part 1 of 3");
    await expect(player).toContainText("Part 2 of 3", { timeout: 15_000 }); // it advanced: real audio played offline

    // The library lists it too.
    await page.goto("/#/library");
    await expect(page.getByRole("region", { name: "Saved on this device" }).getByRole("link", { name: "Ohm's law" })).toBeVisible();
    expect(problems).toEqual([]);

    // Removing frees the space.
    await context.setOffline(false);
    await page.getByRole("button", { name: /^Remove Ohm's law from this device/ }).click();
    await expect(page.getByRole("region", { name: "Saved on this device" })).toHaveCount(0);
    const left = await page.evaluate(async () => (await (await window.caches.open("podclass-offline-audio-v1")).keys()).length);
    expect(left).toBe(0);
  });
});
