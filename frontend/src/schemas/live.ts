import { z } from "zod";

/** Messages the relay sends as JSON. Anything that does not match is dropped, never trusted. */
export const ServerMessage = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ready"), model: z.string().max(120).optional() }),
  z.object({ type: z.literal("transcript"), role: z.enum(["student", "character"]), text: z.string().max(20000) }),
  z.object({ type: z.literal("interrupted") }),
  z.object({ type: z.literal("turn_complete") }),
  z.object({ type: z.literal("go_away") }),
  z.object({ type: z.literal("error"), message: z.string().max(2000).optional() }),
  z.object({ type: z.literal("timing"), captionMs: z.number().nonnegative().nullable().optional(), audioMs: z.number().nonnegative().nullable().optional() }),
]);
export type ServerMessage = z.infer<typeof ServerMessage>;

export const HealthResponse = z.object({ available: z.boolean() }).passthrough();

/** Returns the parsed message or null (never throws). */
export function parseServerMessage(raw: unknown): ServerMessage | null {
  const r = ServerMessage.safeParse(raw);
  return r.success ? r.data : null;
}
