import { z } from "zod";

/**
 * Feature flags and build-time settings, validated once at start-up.
 * Set them in frontend/.env (VITE_*). Secrets never belong here: this file is bundled into the public site,
 * and API keys live only in backend/.env.
 */
const Env = z.object({
  VITE_FEATURE_LIVE_STREAM: z.enum(["on", "off"]).default("on"),
  VITE_FEATURE_COMMAND_PALETTE: z.enum(["on", "off"]).default("on"),
  VITE_FEATURE_MOTION: z.enum(["on", "off"]).default("on"),
  VITE_FEATURE_CURSOR_RING: z.enum(["on", "off"]).default("off"),
});

export type Features = { liveStream: boolean; commandPalette: boolean; motion: boolean; cursorRing: boolean };

export function readFeatures(env: Record<string, unknown> = import.meta.env as Record<string, unknown>): Features {
  const r = Env.safeParse(env);
  const e = r.success ? r.data : Env.parse({});
  return {
    liveStream: e.VITE_FEATURE_LIVE_STREAM === "on",
    commandPalette: e.VITE_FEATURE_COMMAND_PALETTE === "on",
    motion: e.VITE_FEATURE_MOTION === "on",
    cursorRing: e.VITE_FEATURE_CURSOR_RING === "on",
  };
}

export const features: Features = readFeatures();
