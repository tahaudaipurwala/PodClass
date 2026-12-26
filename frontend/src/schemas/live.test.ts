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

import { AuthStateSchema, ClaimCheckSchema, CreateLessonRequestSchema, CreatePodcastRequestSchema, LanguageInfoSchema, LoginFormSchema, QuizStartSchema, RegisterFormSchema, TutorAskSchema, firstIssue } from "./api";
describe("api schemas", () => {
  it("validates requests", () => {
    expect(CreateLessonRequestSchema.safeParse({ notes: "Ohm's law" }).success).toBe(true);
    expect(CreateLessonRequestSchema.safeParse({ notes: "   " }).success).toBe(false);
    expect(CreatePodcastRequestSchema.safeParse({ notes: "x", hosts: 4 }).success).toBe(false);
    expect(CreatePodcastRequestSchema.safeParse({ notes: "x", hosts: 3, minutes: 10 }).success).toBe(true);
    expect(TutorAskSchema.safeParse({ question: "why?", style: "simpler" }).success).toBe(true);
    expect(TutorAskSchema.safeParse({ question: "why?", style: "loud" }).success).toBe(false);
    expect(QuizStartSchema.safeParse({ lessonId: "abc-123", count: 5 }).success).toBe(true);
    expect(QuizStartSchema.safeParse({ lessonId: "../etc", count: 5 }).success).toBe(false);
    expect(ClaimCheckSchema.safeParse({ text: "t", source: "", language: "en" }).success).toBe(true);
  });
  it("validates forms and gives a readable message", () => {
    expect(firstIssue(LoginFormSchema.safeParse({ username: "ab", password: "longenough" }))).toBe("At least 3 characters");
    expect(firstIssue(RegisterFormSchema.safeParse({ username: "abc", password: "longenough", inviteCode: "" }))).toBe("Enter your invite code");
    expect(firstIssue(LoginFormSchema.safeParse({ username: "abc", password: "longenough" }))).toBeNull();
  });
  it("validates responses", () => {
    expect(AuthStateSchema.safeParse({ required: false, user: null }).success).toBe(true);
    expect(AuthStateSchema.safeParse({ required: "no" }).success).toBe(false);
    expect(LanguageInfoSchema.safeParse({ code: "en", name: "English" }).success).toBe(false);
  });
});
