import { describe, expect, it } from "vitest";
import { lessonHash, parseHash, podcastHash, studioHash } from "./router";

describe("parseHash", () => {
  it("opens a lesson for a well-formed id", () => {
    expect(parseHash("#/lesson/lsn_0123456789abcdef")).toEqual({ page: "lesson", id: "lsn_0123456789abcdef" });
    expect(parseHash(lessonHash("lsn_0123456789abcdef"))).toEqual({ page: "lesson", id: "lsn_0123456789abcdef" });
  });
  it("falls back to the input page for anything else", () => {
    for (const hash of ["", "#", "#/", "#/lesson/", "#/lesson/x", "#/lesson/lsn_XYZ", "#/lesson/lsn_0123456789abcdef/x", "#/other", "#/podcast/x", "#/podcast/pod_XYZ", "#/podcast/pod_0123456789abcdef/x"]) {
      expect(parseHash(hash)).toEqual({ page: "new" });
    }
  });
  it("opens the podcast studio and a podcast", () => {
    expect(parseHash(studioHash)).toEqual({ page: "podcasts" });
    expect(parseHash("#/podcast/")).toEqual({ page: "podcasts" });
    expect(parseHash(podcastHash("pod_0123456789abcdef"))).toEqual({ page: "podcast", id: "pod_0123456789abcdef" });
  });
});

describe("library and session routes", () => {
  it("knows the library, the session form and a session", () => {
    expect(parseHash("#/library")).toEqual({ page: "library" });
    expect(parseHash("#/session")).toEqual({ page: "sessions" });
    expect(parseHash("#/session/ses_0123456789abcdef")).toEqual({ page: "session", id: "ses_0123456789abcdef" });
  });
  it("sends a malformed session id to the session form", () => {
    expect(parseHash("#/session/nope")).toEqual({ page: "sessions" });
    expect(parseHash("#/session/ses_0123456789abcdef/../x")).toEqual({ page: "new" });
  });
});

describe("study pack route", () => {
  it("accepts a lesson id and rejects anything else", () => {
    expect(parseHash("#/pack/lsn_0123456789abcdef")).toEqual({ page: "pack", id: "lsn_0123456789abcdef" });
    expect(parseHash("#/pack/nope")).toEqual({ page: "new" });
  });
});
