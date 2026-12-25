import { z } from "zod";
import type { TonePracticePrompt } from "@/lib/tone-practice";
import { LESSON_STEPS } from "@/lib/lesson";
import { SPEECH_VOICES, TEXT_MODELS } from "@/lib/models";

export const sessionStartSchema = z.object({
  mode: z.enum(["daily", "ask", "quick"])
});

export const sessionEndSchema = z.object({
  sessionId: z.string().uuid(),
  durationSec: z.number().int().nonnegative(),
  summary: z.string().max(2000).optional()
});

export const tonePracticeAttemptSchema = z.object({
  promptId: z.string().min(1),
  toneContrast: z.string()
    .regex(/^[1-4]\/[1-4]$/)
    .transform((value) => value as TonePracticePrompt["toneContrast"]),
  selectedAnswer: z.string().min(1),
  correctAnswer: z.string().min(1),
  result: z.enum(["correct", "incorrect"]),
  selfRating: z.number().int().min(1).max(5).optional(),
  confidence: z.number().int().min(1).max(5).optional(),
  timestamp: z.string().datetime()
});

export const tonePracticeAttemptsSchema = z.object({
  sessionId: z.string().uuid(),
  attempts: z.array(tonePracticeAttemptSchema).min(1).max(25)
});

export const chatSchema = z.object({
  sessionId: z.string().uuid(),
  message: z.string().trim().min(1).max(8000),
  intent: z.string().max(64).optional(),
  saveToReview: z.boolean().optional(),
  verifyMode: z.boolean().optional(),
  modelSelectionMode: z.enum(["auto", "simple", "complex", "custom"]).default("auto"),
  customModel: z.enum(TEXT_MODELS).optional(),
  planSnippet: z.string().max(1000).optional()
}).refine((body) => body.modelSelectionMode !== "custom" || !!body.customModel, {
  path: ["customModel"], message: "Choose a supported OpenAI model."
});

export const srsGradeSchema = z.object({
  cardId: z.string().uuid(),
  grade: z.enum(["again", "hard", "good", "easy"]),
  /** Counts the review towards minutes and streaks. */
  sessionId: z.string().uuid().optional()
});

export const memoryDeleteSchema = z.object({
  memoryId: z.string().uuid()
});

export const ttsSchema = z.object({
  text: z.string().trim().min(1).max(1200),
  voiceId: z.enum(SPEECH_VOICES).optional(),
  speed: z.number().min(0.5).max(1.5).optional(),
  lang: z.enum(["zh", "en"]).optional()
});

export const onboardingSchema = z.object({
  goals: z.array(z.string().max(200)).min(1).max(20),
  interests: z.array(z.string().max(200)).max(30).default([]),
  level: z.enum(["beginner", "intermediate", "advanced"]),
  timezone: z.string().max(64),
  coachStyle: z.enum(["strict", "friendly", "playful", "concise"]),
  minutesPerDay: z.number().min(5).max(60),
  preferredSimpleModel: z.enum(TEXT_MODELS).optional(),
  preferredComplexModel: z.enum(TEXT_MODELS).optional(),
  reminderHour: z.number().int().min(0).max(23).nullable().optional()
});

const DAY_MS = 24 * 60 * 60 * 1000;

const eventDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const time = Date.parse(`${value}T00:00:00Z`);
  // A day's grace covers learners west of UTC. The round trip rejects dates like 30 February.
  return !Number.isNaN(time)
    && new Date(time).toISOString().startsWith(value)
    && time >= Date.now() - 2 * DAY_MS
    && time <= Date.now() + 730 * DAY_MS;
}, "Choose a date from today up to two years ahead.");

export const lessonCreateSchema = z.union([
  z.object({ topicId: z.string().min(1).max(40), eventDate: eventDateSchema.optional() }).strict(),
  z.object({
    request: z.string().trim().min(8, "Describe the situation in a few more words.").max(500),
    lastTime: z.string().trim().max(500).optional(),
    eventDate: eventDateSchema.optional()
  }).strict()
]);

export const lessonActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("step"),
    step: z.enum(LESSON_STEPS),
    correct: z.number().int().min(0).max(20),
    total: z.number().int().min(0).max(20)
  }),
  z.object({ action: z.literal("rehearse"), turn: z.number().int().min(0).max(50), message: z.string().trim().min(1).max(300) }),
  z.object({ action: z.literal("restart") }),
  z.object({ action: z.literal("write"), text: z.string().trim().min(1).max(300) }),
  z.object({ action: z.literal("finish") }),
  z.object({ action: z.literal("reflect"), outcome: z.enum(["well", "mixed", "hard"]), note: z.string().trim().max(500).default("") })
]);
