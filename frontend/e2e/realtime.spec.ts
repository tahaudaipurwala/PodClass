import { expect, test } from "@playwright/test";
// @ts-expect-error plain JS modules from the relay package
import { createRelay } from "../../realtime/src/relay.js";
// @ts-expect-error plain JS test helper
import { fakeGemini } from "../../realtime/test/fake-gemini.js";

/**
 * The streaming call end to end in a real browser: real relay, real WebSocket through Vite's proxy, real AudioWorklet
 * on Chromium's fake microphone, real AudioContext playback. Only Gemini itself is faked (tone + captions), so this
 * proves our code path, not Google's service.
 */
let gem: ReturnType<typeof fakeGemini>;
let relay: ReturnType<typeof createRelay>;

test.beforeAll(async () => {
  gem = fakeGemini({ toneMs: 1500 });
  await new Promise((r) => gem.wss.on("listening", r));
  relay = createRelay({ apiKey: "E2E-KEY", geminiUrl: gem.url(), model: "fake" });
  await new Promise<void>((r) => relay.server.listen(8090, "127.0.0.1", r));
});
test.afterAll(() => { relay.wss.close(); gem.wss.close(); relay.server.close(); });

test("streaming call: spoken greeting first, mic streams up, typing works while it talks, mute keeps the call", async ({ page }) => {
  // the browser must never see the key
  const bodies: string[] = [];
  page.on("response", async (r) => { if (r.url().includes("/api/live-call/health")) bodies.push(await r.text()); });
  // record every audio buffer the page schedules: proves real playback is being queued, and that chunks are chained without gaps
  await page.addInitScript(() => {
    const w = window as unknown as { __starts: { when: number; dur: number; at: number }[] };
    w.__starts = [];
    const orig = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when?: number, ...rest: [number?, number?]) {
      w.__starts.push({ when: when ?? 0, dur: this.buffer?.duration ?? 0, at: performance.now() });
      return orig.call(this, when, ...rest);
    };
  });
  await page.goto("/#/live");
  const clickedAt = Date.now();
  await page.getByRole("button", { name: /Start the call with/ }).click();

  // greeting: audio plays (state "speaking") and the caption appears, with nobody having said anything
  await expect(page.getByText(/is speaking/)).toBeVisible({ timeout: 8000 });
  await expect(page.locator(".vc-caption")).toContainText("friendly robot");
  expect(gem.seen.some((m: { realtimeInput?: { text?: string } }) => m.realtimeInput?.text?.includes("joined the call"))).toBe(true);

  const read = () => page.evaluate(() => (window as unknown as { __starts: { when: number; dur: number }[] }).__starts);
  await expect.poll(async () => (await read()).length, { timeout: 5000 }).toBeGreaterThanOrEqual(5);
  const starts = await read();
  expect(starts[0]!.dur).toBeCloseTo(0.1, 2); // 100 ms chunks at 24 kHz
  for (let i = 1; i < Math.min(starts.length, 10); i++) {
    if (starts[i]!.when - starts[i - 1]!.when > 0.5) break; // a new answer begins
    expect(starts[i]!.when - (starts[i - 1]!.when + starts[i - 1]!.dur)).toBeLessThan(0.002); // gapless
  }
  console.log(`greeting audible ${Date.now() - clickedAt} ms after the click (fake Gemini answers instantly; real Gemini adds its own time)`);

  // the microphone streams up on its own (Chromium's fake mic), no button pressed
  await expect.poll(() => gem.stats.micFrames, { timeout: 8000 }).toBeGreaterThan(10);

  // typing while it is speaking is accepted at once and answered on the same connection
  await page.getByPlaceholder("Type instead…").fill("what is a noun?");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.locator(".vc-caption")).toContainText("You said: what is a noun?", { timeout: 8000 });
  expect(relay.sessions()).toBe(1); // still the same single connection

  // answer finishes -> listening again
  await expect(page.getByText("Listening…").first()).toBeVisible({ timeout: 8000 });

  // mute: frames stop, the call and its memory stay
  await page.getByRole("button", { name: /Mute the microphone/ }).click();
  await expect(page.getByText("Microphone muted")).toBeVisible();
  await page.waitForTimeout(300);
  const frozen = gem.stats.micFrames;
  await page.waitForTimeout(700);
  expect(gem.stats.micFrames - frozen).toBeLessThanOrEqual(1);
  expect(relay.sessions()).toBe(1);
  // typing still works while muted
  await page.getByPlaceholder("Type instead…").fill("still there?");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.locator(".vc-caption")).toContainText("You said: still there?", { timeout: 8000 });
  await page.getByText("Everything said so far").click();
  await expect(page.locator(".call-log")).toContainText("what is a noun?");
  await page.getByRole("button", { name: /Turn the microphone on/ }).click();
  await expect.poll(() => gem.stats.micFrames, { timeout: 5000 }).toBeGreaterThan(frozen + 5);

  await page.getByRole("button", { name: "End call" }).click();
  await expect.poll(() => relay.sessions()).toBe(0);
  for (const b of bodies) expect(b).not.toContain("E2E-KEY");
});
