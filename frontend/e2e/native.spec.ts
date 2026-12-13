import { expect, test } from "@playwright/test";

// The mobile app is this same web app inside a native shell that sets window.Capacitor. Here the shell
// is simulated, and the "server" is the mock backend on ANOTHER origin, so cross-origin rules
// (CORS preflight, SSE, audio) apply as they will on a phone. It is not a real Android WebView.
const SERVER = "http://127.0.0.1:18181";

test.describe("mobile shell (simulated)", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { Capacitor: unknown }).Capacitor = { isNativePlatform: () => true };
    });
  });

  test("asks for the server, refuses plain http to a remote host, then makes and plays a lesson across origins", async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (e) => problems.push(String(e)));
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Connect to your PodClass server" })).toBeVisible();

    await page.getByLabel("Server address").fill("http://pod.example.com");
    await page.getByRole("button", { name: "Test and save" }).click();
    await expect(page.getByRole("alert")).toContainText("Use https://");

    await page.getByLabel("Server address").fill("http://127.0.0.1:1"); // nothing listens there
    await page.getByRole("button", { name: "Test and save" }).click();
    await expect(page.getByRole("alert")).toContainText("Could not reach the server");

    await page.getByLabel("Server address").fill(SERVER);
    await page.getByRole("button", { name: "Test and save" }).click();
    await expect(page.getByRole("heading", { name: "Turn your notes into a lesson" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Server" })).toBeVisible();

    await page.getByLabel("Your notes").fill("Explain Ohm's law in simple words please.");
    await page.getByLabel("Level").selectOption("school");
    await page.getByRole("button", { name: "Create lesson" }).click();
    await expect(page.getByText("Lesson ready")).toBeVisible(); // POST + preflight + SSE across origins
    await page.getByRole("button", { name: "Listen to the lesson" }).click();
    const player = page.getByRole("status", { name: "Player status" });
    await expect(player).toContainText("Part 1 of 3");
    await expect(player).toContainText("Part 2 of 3", { timeout: 15_000 }); // audio from the other origin played
    await expect(page.getByRole("button", { name: "Save for offline" })).toHaveCount(0); // not offered in the app
    expect(await page.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.length))).toBe(0);
    expect(problems).toEqual([]);
  });

  test("an origin the server does not list is refused with a helpful message", async ({ page }) => {
    // 127.0.0.1:4173 is allowed by the mock; localhost:4173 is not.
    await page.goto("http://localhost:4173/");
    await expect(page.getByRole("heading", { name: "Connect to your PodClass server" })).toBeVisible();
    await page.getByLabel("Server address").fill(SERVER);
    await page.getByRole("button", { name: "Test and save" }).click();
    await expect(page.getByRole("alert")).toContainText("PODCLASS_CORS_ORIGINS");
  });
});
