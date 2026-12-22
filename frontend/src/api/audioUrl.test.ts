import { describe, expect, it } from "vitest";
import { createApiClient } from "./client";

describe("audioUrl", () => {
  const api = createApiClient({ baseUrl: "" });
  const hash = "a".repeat(64);
  const token = "shr_" + "0123456789abcdef".repeat(2);
  it("accepts our own audio and a shared lesson's audio, nothing else", () => {
    expect(api.audioUrl(`/api/v1/audio/${hash}.wav`)).toBe(`/api/v1/audio/${hash}.wav`);
    expect(api.audioUrl(`/api/v1/shared/${token}/audio/3`)).toBe(`/api/v1/shared/${token}/audio/3`);
    expect(api.audioUrl(`/api/v1/shared/${token}/audio/3/../../x`)).toBeNull();
    expect(api.audioUrl(`/api/v1/shared/${token}/audio/12345`)).toBeNull();
    expect(api.audioUrl(`/api/v1/shared/shr_short/audio/1`)).toBeNull();
    expect(api.audioUrl("https://evil.example/a.wav")).toBeNull();
    expect(api.audioUrl("javascript:alert(1)")).toBeNull();
    expect(api.audioUrl(null)).toBeNull();
  });
});
