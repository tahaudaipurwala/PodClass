import { z } from "zod";
import type {
  AnswerStyle, AuthState, ConnectionInfo, ConnectionInput, CreateLessonRequest, CreatePodcastRequest, LanguageInfo, ReviewGrade,
} from "../api/types";

/**
 * Zod schemas for the API's request and response bodies, with types read back by z.infer.
 * The hand-written parsers in api/client.ts still do the parsing the app relies on; these schemas are the shared,
 * reusable description (a future phone client can import this file) and are checked against the app's types at compile time.
 */
export const Id = z.string().regex(/^[A-Za-z0-9_-]{4,64}$/, "Not a valid id");
export const Notes = z.string().trim().min(1, "Add some notes first").max(200_000, "Too long");

/* ---------- requests ---------- */
export const CreateLessonRequestSchema = z.object({
  notes: Notes, language: z.string().min(2).max(24).optional(), level: z.enum(["school", "undergraduate", "postgraduate"]).optional(), voice: z.string().min(1).max(64).optional(),
});
export const CreatePodcastRequestSchema = z.object({
  notes: Notes, language: z.string().min(2).max(24).optional(), hosts: z.union([z.literal(2), z.literal(3)]).optional(),
  minutes: z.number().int().min(1).max(30).optional(), voices: z.object({ presenter: z.string().optional(), expert: z.string().optional(), student: z.string().optional() }).optional(),
});
export const AnswerStyleSchema = z.enum(["free", "simpler", "deeper", "example", "quiz"]);
export const TutorAskSchema = z.object({ question: z.string().trim().min(1).max(4000), style: AnswerStyleSchema });
export const ReviewGradeSchema = z.enum(["again", "hard", "good", "easy"]);
export const QuizStartSchema = z.object({ lessonId: Id, count: z.number().int().min(1).max(20) });
export const ClaimCheckSchema = z.object({ text: z.string().trim().min(1).max(20_000), source: z.string().max(200_000), language: z.string().min(2).max(24) });
export const ConnectionInputSchema = z.object({
  kind: z.enum(["gemini", "openai"]), baseUrl: z.string().max(300), model: z.string().max(120), apiKey: z.string().max(400),
});
export const LoginFormSchema = z.object({ username: z.string().trim().min(3, "At least 3 characters").max(40), password: z.string().min(8, "At least 8 characters").max(200) });
export const RegisterFormSchema = LoginFormSchema.extend({ inviteCode: z.string().trim().min(1, "Enter your invite code").max(100) });

/* ---------- responses ---------- */
export const LanguageInfoSchema = z.object({
  code: z.string(), name: z.string(), native_name: z.string(), region: z.string(), rtl: z.boolean(), speech: z.boolean(), has_voice_pack: z.boolean(), note: z.string(),
});
export const ConnectionInfoSchema = z.object({
  configured: z.boolean(), kind: z.enum(["gemini", "openai"]), baseUrl: z.string(), model: z.string(), keySet: z.boolean(), canEdit: z.boolean(), active: z.string(),
});
export const AuthStateSchema = z.object({ required: z.boolean(), user: z.object({ id: z.string(), username: z.string() }).nullable() });

/* ---------- inferred types ---------- */
export type LoginForm = z.infer<typeof LoginFormSchema>;
export type RegisterForm = z.infer<typeof RegisterFormSchema>;
export type TutorAsk = z.infer<typeof TutorAskSchema>;

/* ---------- compile-time proof that the schemas and the app's types agree (no runtime cost) ---------- */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
const _lang: Same<z.infer<typeof LanguageInfoSchema>, LanguageInfo> = true;
const _conn: Same<z.infer<typeof ConnectionInfoSchema>, ConnectionInfo> = true;
const _auth: Same<z.infer<typeof AuthStateSchema>, AuthState> = true;
const _connIn: Same<z.infer<typeof ConnectionInputSchema>, ConnectionInput> = true;
const _style: Same<z.infer<typeof AnswerStyleSchema>, AnswerStyle> = true;
const _grade: Same<z.infer<typeof ReviewGradeSchema>, ReviewGrade> = true;
const _lesson: [CreateLessonRequest] extends [z.infer<typeof CreateLessonRequestSchema>] ? true : never = true;
const _pod: [CreatePodcastRequest] extends [z.infer<typeof CreatePodcastRequestSchema>] ? true : never = true;
void [_lang, _conn, _auth, _connIn, _style, _grade, _lesson, _pod];

/** First error message of a failed parse, for showing under a form field; null when the value is fine. */
export function firstIssue(result: { success: boolean; error?: z.ZodError }): string | null {
  return result.success ? null : result.error?.issues[0]?.message ?? "Check this field";
}
