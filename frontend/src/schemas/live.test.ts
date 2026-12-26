import { describe, expect, it } from "vitest";
import { parseServerMessage } from "./live";
import { readFeatures } from "../config/features";

describe("live message schema", () => {
  it("accepts a good transcript and rejects bad shapes", () => {
    expect(parseServerMessage({ type: "transcript", role: "character", text: "Hi" })).not.toBeNull();
    expect(parseServerMessage({ type: "transcript", role: "robot", text: "Hi" })).toBeNull();
    expect(parseServerMessage({ type: "nope" })).toBeNull();
    expect(parseServerMessage("x")).toBeNull();
    expect(parseServerMessage({ type: "timing", captionMs: -5 })).toBeNull();
  });
});
describe("feature flags", () => {
  it("defaults on and survives garbage", () => {
    expect(readFeatures({}).liveStream).toBe(true);
    expect(readFeatures({ VITE_FEATURE_LIVE_STREAM: "off" }).liveStream).toBe(false);
    expect(readFeatures({ VITE_FEATURE_LIVE_STREAM: "banana" }).liveStream).toBe(true);
  });
});
