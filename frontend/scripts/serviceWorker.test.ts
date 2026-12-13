import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs module without types
import { buildServiceWorker, listFiles, versionOf } from "./buildServiceWorker.mjs";

const TEMPLATE = readFileSync(join(__dirname, "..", "public", "sw.js"), "utf8");

interface Worker {
  decide(method: string, url: string, scope: string, mode: string, precache: Set<string>): string;
  precacheUrlSet(scope: string): Set<string>;
  parseRange(header: string | null, length: number): { start: number; end: number } | "invalid" | null;
}

/** Loads sw.js the way a test can: placeholders filled, run as a CommonJS module (no worker globals). */
function load(files: string[]): Worker {
  const code = TEMPLATE.replace('"__VERSION__"', '"t1"').replace("__PRECACHE__", JSON.stringify(files));
  const module = { exports: {} as Worker };
  new Function("module", code)(module);
  return module.exports;
}

function fakeDist(): string {
  const dir = mkdtempSync(join(tmpdir(), "pc-dist-"));
  mkdirSync(join(dir, "assets"));
  writeFileSync(join(dir, "index.html"), "<html></html>");
  writeFileSync(join(dir, "assets", "app-1.js"), "console.log(1)");
  writeFileSync(join(dir, "assets", "app-1.js.map"), "{}");
  writeFileSync(join(dir, "assets", "font.woff2"), "w2");
  writeFileSync(join(dir, "assets", "font.woff"), "w1");
  writeFileSync(join(dir, "assets", "font.ttf"), "tt");
  writeFileSync(join(dir, "sw.js"), TEMPLATE);
  return dir;
}

const SCOPE = "https://pod.example/";
const FILES = ["./", "index.html", "assets/app-1.js"];

describe("service worker: what it answers", () => {
  const sw = load(FILES);
  const set = sw.precacheUrlSet(SCOPE);
  const decide = (method: string, url: string, mode = "no-cors") => sw.decide(method, url, SCOPE, mode, set);

  it("keeps built files and the page", () => {
    expect(decide("GET", "https://pod.example/assets/app-1.js")).toBe("shell");
    expect(decide("GET", "https://pod.example/", "navigate")).toBe("navigation");
    expect(decide("GET", "https://pod.example/index.html?x=1")).toBe("shell");
  });
  it("never touches the API, except to read audio the person saved", () => {
    expect(decide("GET", "https://pod.example/api/v1/lessons/lsn_0123456789abcdef")).toBe("ignore");
    expect(decide("GET", "https://pod.example/api/v1/tutor/lsn_0123456789abcdef")).toBe("ignore");
    expect(decide("GET", "https://pod.example/api/v1/events", "navigate")).toBe("ignore");
    expect(decide("POST", "https://pod.example/api/v1/audio/" + "a".repeat(64) + ".wav")).toBe("ignore");
    expect(decide("GET", "https://pod.example/api/v1/audio/" + "a".repeat(64) + ".wav")).toBe("saved-audio");
    expect(decide("GET", "https://pod.example/api/v1/audio/not-a-hash.wav")).toBe("ignore");
    expect(decide("GET", "https://pod.example/api/v1/audio/" + "a".repeat(64) + ".wav/../../lessons")).toBe("ignore");
  });
  it("ignores writes and other sites and unknown files", () => {
    expect(decide("POST", "https://pod.example/assets/app-1.js")).toBe("ignore");
    expect(decide("GET", "https://elsewhere.example/assets/app-1.js")).toBe("ignore");
    expect(decide("GET", "https://pod.example/assets/other.js")).toBe("ignore");
  });
  it("works under a sub-path", () => {
    const sub = "https://pod.example/app/";
    const subSet = sw.precacheUrlSet(sub);
    expect(sw.decide("GET", "https://pod.example/app/assets/app-1.js", sub, "no-cors", subSet)).toBe("shell");
    expect(sw.decide("GET", "https://pod.example/app/api/v1/health", sub, "no-cors", subSet)).toBe("ignore");
    expect(sw.decide("GET", "https://pod.example/other/assets/app-1.js", sub, "no-cors", subSet)).toBe("ignore");
  });
});

describe("service worker: Range requests on saved audio", () => {
  const { parseRange } = load(FILES);
  it("reads the usual forms", () => {
    expect(parseRange("bytes=0-99", 1000)).toEqual({ start: 0, end: 99 });
    expect(parseRange("bytes=500-", 1000)).toEqual({ start: 500, end: 999 });
    expect(parseRange("bytes=-100", 1000)).toEqual({ start: 900, end: 999 });
    expect(parseRange("bytes=900-5000", 1000)).toEqual({ start: 900, end: 999 }); // end is clamped
    expect(parseRange("bytes=0-0", 1000)).toEqual({ start: 0, end: 0 });
  });
  it("has no opinion when there is no usable header", () => {
    expect(parseRange(null, 1000)).toBeNull();
    expect(parseRange("", 1000)).toBeNull();
    expect(parseRange("items=0-5", 1000)).toBeNull();
    expect(parseRange("bytes=-", 1000)).toBeNull();
    expect(parseRange("bytes=0-1,5-9", 1000)).toBeNull(); // several ranges: answer with the whole file
  });
  it("refuses a range outside the file", () => {
    expect(parseRange("bytes=1000-1100", 1000)).toBe("invalid");
    expect(parseRange("bytes=50-10", 1000)).toBe("invalid");
    expect(parseRange("bytes=-0", 1000)).toBe("invalid");
  });
});

describe("buildServiceWorker", () => {
  it("lists files without maps, old font formats or the worker", () => {
    expect(listFiles(fakeDist())).toEqual(["assets/app-1.js", "assets/font.woff2", "index.html"]);
  });
  it("fills the placeholders and the result is valid JavaScript with a changing version", () => {
    const dir = fakeDist();
    const { version, files } = buildServiceWorker(dir);
    const built = readFileSync(join(dir, "sw.js"), "utf8");
    expect(built).not.toContain("__PRECACHE__");
    expect(built).not.toContain("__VERSION__");
    expect(built).toContain(JSON.stringify(version));
    expect(files).toContain("index.html");
    new Function("module", built)({ exports: {} }); // parses and runs
    const again = fakeDist();
    writeFileSync(join(again, "assets", "app-1.js"), "console.log(2)");
    expect(versionOf(again, listFiles(again))).not.toBe(version);
  });
  it("refuses to run twice on the same folder", () => {
    const dir = fakeDist();
    buildServiceWorker(dir);
    expect(() => buildServiceWorker(dir)).toThrow(/placeholders/);
  });
});
