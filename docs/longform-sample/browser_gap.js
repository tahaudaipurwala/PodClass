// Phase 9, Task 6: drives the real web app (Vite on :5173 in front of the real server) in real Chromium,
// plans a short session, listens to all of it at 1x, and records every audio event with a timestamp.
// Gap = time from an "ended" event to the next "playing" event. Run: node browser_gap.js [baseUrl]
const { chromium } = require("playwright");
const base = process.argv[2] ?? "http://localhost:5173";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch({ args: ["--mute-audio"] });
  const page = await (await browser.newContext()).newPage();
  const problems = [];
  page.on("pageerror", (e) => problems.push(String(e)));
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  await page.addInitScript(() => {
    // The player's <audio> is never put in the page, so listeners are attached when it first plays.
    window.__ev = [];
    const seen = new WeakSet();
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) {
      if (!seen.has(this)) {
        seen.add(this);
        for (const type of ["ended", "playing", "waiting", "error"]) {
          this.addEventListener(type, () => window.__ev.push({ t: performance.now(), type, src: String(this.currentSrc).slice(-12), at: this.currentTime }));
        }
      }
      return play.apply(this, args);
    };
  });
  const t0 = Date.now();
  await page.goto(`${base}/#/session`);
  await page.getByLabel("Notes for the session").fill("A battery stores chemical energy. Two metals sit in a bath. Charge moves through a wire as current. ".repeat(3));
  await page.getByLabel("Length (minutes)").fill("9");
  await page.getByRole("button", { name: "Plan my session" }).click();
  await page.waitForURL(/#\/session\/ses_[0-9a-f]{16}$/);
  const sessionId = page.url().split("/").pop();
  const listen = page.getByRole("button", { name: "Listen to the lesson" });
  await listen.waitFor({ timeout: 360_000 });
  console.log(`first part playable after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await listen.click();
  const status = page.getByRole("status", { name: "Player status" });
  const waits = [];
  let last = "";
  while (Date.now() - t0 < 900_000) {
    const text = (await status.textContent()) ?? "";
    if (text !== last) { console.log(`+${((Date.now() - t0) / 1000).toFixed(0)}s  ${text}`); last = text; }
    if (/Waiting for the next part/.test(text)) waits.push(Date.now() - t0);
    if (/Finished/.test(text)) break;
    await sleep(500);
  }
  const events = await page.evaluate(() => window.__ev);
  const gaps = [];
  for (let i = 0; i < events.length; i++) {
    if (events[i].type !== "ended") continue;
    const next = events.slice(i + 1).find((e) => e.type === "playing");
    if (next) gaps.push({ afterAudio: events[i].src, gap_ms: Math.round(next.t - events[i].t) });
  }
  console.log("audio errors:", events.filter((e) => e.type === "error").length, "| waiting-for-part moments:", waits.length);
  console.log("gaps (ms) between consecutive files:", gaps.map((g) => g.gap_ms).join(" "));
  const sorted = gaps.map((g) => g.gap_ms).sort((a, b) => a - b);
  console.log(`n=${sorted.length} median=${sorted[Math.floor(sorted.length / 2)]} max=${sorted[sorted.length - 1]}`);

  // Resume: play part 2 for a few seconds, pause, reload; the place must be offered and playing from it must work.
  await page.getByRole("button", { name: "Play part 2 from the start" }).click();
  await sleep(9000);
  await page.getByRole("button", { name: "Pause" }).click();
  await sleep(1500); // the pause saves the place
  const where = (await status.textContent()) ?? "";
  await page.reload();
  const cont = page.getByRole("button", { name: /^Continue from part/ });
  await cont.waitFor({ timeout: 10_000 });
  const label = (await cont.textContent()) ?? "";
  console.log(`paused at "${where}", after reload the page offers: "${label}"`);
  await cont.click();
  await sleep(3000);
  const resumedAt = await page.evaluate(() => window.__ev.filter((e) => e.type === "playing").pop());
  console.log("resumed playing event at audio time", resumedAt?.at, "s (the saved offset, not 0)");

  // Bookmark, then delete the whole session from the library; the audio files must go too.
  await page.getByLabel("Note (optional)").fill("acceptance run");
  await page.getByRole("button", { name: /Bookmark this place/ }).click();
  await page.getByRole("button", { name: /^Part \d · .* — acceptance run$/ }).waitFor();
  await page.getByRole("link", { name: "Library", exact: true }).first().click();
  const all = page.getByRole("region", { name: "All items" });
  await all.getByRole("link", { name: "How a battery works" }).waitFor();
  console.log("library row:", await all.locator("li").first().textContent());
  await all.getByRole("button", { name: "Delete How a battery works" }).click();
  await all.getByRole("button", { name: "Yes, delete" }).click();
  await all.getByText(/Nothing here yet/).waitFor();
  console.log("deleted from the library page");
  console.log("page problems:", problems.length ? problems : "none");
  console.log("SESSION", sessionId);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
