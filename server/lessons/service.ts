import { randomUUID } from "crypto";
import { env, isOpenAIEnabled } from "@/lib/env";
import {
  type Feedback,
  type Lesson,
  type LessonContent,
  type LessonStep,
  type LessonSummary,
  type ReflectionOutcome,
  LESSON_STEPS,
  MAX_REHEARSAL_TURNS,
  daysBetween,
  hanOnly,
  pinyinText
} from "@/lib/lesson";
import type { Profile } from "@/lib/types";
import { getTodayPlanFocus, localDateString, markPlanProgress } from "@/server/agents/curriculumPlanner";
import { checkWriting, generateLessonContent, rehearse } from "@/server/agents/lessonCoach";
import { mistakesForPrompt, recordMistake } from "@/server/lessons/mistakes";
import { LIBRARY_TOPICS, libraryLesson } from "@/server/lessons/library";
import {
  addMemory,
  addSrsCards,
  createSession,
  deleteMemory,
  endSession,
  getAllCards,
  getProfile,
  getSessionForUser,
  listVocabItems,
  recordLessonStep
} from "@/server/store";
import { estimateSessionDurationSec, isStaleSession } from "@/server/store/sessionActivity";
import { getDailyLesson, getLesson, insertLesson, listLessons, removeLesson, updateLesson } from "@/server/store/lessons";

/** Short, because a ready-made lesson can take over. */
const DAILY_TIMEOUT_MS = 40_000;
/** Nothing can replace the learner's own situation, so allow several times the usual 13 seconds. */
const SITUATION_TIMEOUT_MS = 60_000;

function newLesson(input: Pick<Lesson, "userId" | "kind" | "source" | "content"> & Partial<Lesson>): Lesson {
  const now = new Date().toISOString();
  return {
    id: randomUUID(),
    steps: {},
    rehearsal: { turns: [], goalsMet: [], finished: false },
    createdAt: now,
    updatedAt: now,
    revision: 1,
    ...input
  };
}

async function recentVocab(userId: string) {
  return (await listVocabItems(userId).catch(() => [])).slice(0, 12).map((item) => item.hanzi);
}

export function summarizeLesson(lesson: Lesson, today: string): LessonSummary {
  return {
    id: lesson.id,
    kind: lesson.kind,
    title: lesson.content.title,
    topicId: lesson.topicId,
    eventDate: lesson.eventDate,
    daysUntil: lesson.eventDate ? daysBetween(today, lesson.eventDate) : undefined,
    stepsDone: LESSON_STEPS.filter((step) => lesson.steps[step]).length,
    completed: Boolean(lesson.completedAt),
    reflected: Boolean(lesson.reflection),
    updatedAt: lesson.updatedAt
  };
}

export async function lessonOverview(userId: string) {
  const [profile, lessons] = await Promise.all([getProfile(userId), listLessons(userId)]);
  const today = localDateString(new Date(), profile?.timezone);
  const daily = lessons.find((lesson) => lesson.kind === "daily" && lesson.lessonDate === today);
  return {
    today,
    daily: daily ? summarizeLesson(daily, today) : null,
    situations: lessons.filter((lesson) => lesson.kind === "situation").map((lesson) => summarizeLesson(lesson, today)),
    topics: LIBRARY_TOPICS,
    /** Without a model only the ready-made situations are available. */
    customAvailable: isOpenAIEnabled()
  };
}

/** The ready-made situation this learner has gone longest without. */
function nextLibraryTopic(lessons: Lesson[]) {
  const lastSeen = new Map<string, string>();
  for (const lesson of lessons) {
    if (lesson.topicId && (lastSeen.get(lesson.topicId) ?? "") < lesson.createdAt) lastSeen.set(lesson.topicId, lesson.createdAt);
  }
  return [...LIBRARY_TOPICS].sort((a, b) => (lastSeen.get(a.id) ?? "").localeCompare(lastSeen.get(b.id) ?? ""))[0].id;
}

async function dailyContent(userId: string, profile: Profile | null): Promise<Pick<Lesson, "source" | "content" | "topicId">> {
  const plan = await getTodayPlanFocus(userId).catch(() => null);
  if (plan && isOpenAIEnabled()) {
    try {
      const situation = `${plan.item.title}. ${plan.item.canDo}. ${plan.item.lessonFocus}`;
      const content = await generateLessonContent(userId, { situation, profile, vocab: await recentVocab(userId), mistakes: await mistakesForPrompt(userId) }, env.openaiComplexModel, DAILY_TIMEOUT_MS);
      return { source: "generated", content };
    } catch (error) {
      // There is always a lesson today, even when the model is down or the allowance is spent.
      console.warn("Daily lesson used the library:", error instanceof Error ? error.name : "unknown error");
    }
  }
  const topicId = nextLibraryTopic(await listLessons(userId));
  return { source: "library", topicId, content: libraryLesson(topicId)! };
}

const inFlight = new Map<string, Promise<Lesson>>();

/** Double taps share one generation, so they are neither charged nor stored twice. */
function once(key: string, create: () => Promise<Lesson>) {
  const pending = inFlight.get(key);
  if (pending) return pending;
  const task = create().finally(() => inFlight.delete(key));
  inFlight.set(key, task);
  return task;
}

export async function startDailyLesson(userId: string): Promise<Lesson> {
  const profile = await getProfile(userId);
  const lessonDate = localDateString(new Date(), profile?.timezone);
  return once(`daily:${userId}:${lessonDate}`, async () => {
    const existing = await getDailyLesson(userId, lessonDate);
    if (existing) return existing;
    const lesson = newLesson({ userId, kind: "daily", lessonDate, ...await dailyContent(userId, profile) });
    if (await insertLesson(lesson)) return lesson;
    // Another server instance finished first.
    return (await getDailyLesson(userId, lessonDate)) ?? lesson;
  });
}

export async function startTopicLesson(userId: string, topicId: string, eventDate?: string): Promise<Lesson | null> {
  const content = libraryLesson(topicId);
  if (!content) return null;
  return once(`topic:${userId}:${topicId}`, async () => {
    const open = (await listLessons(userId)).find((lesson) => lesson.kind === "situation" && lesson.topicId === topicId && !lesson.completedAt);
    if (open) return (!eventDate || eventDate === open.eventDate) ? open : (await updateLesson(userId, open.id, (lesson) => ({ ...lesson, eventDate }))) ?? open;
    const lesson = newLesson({ userId, kind: "situation", source: "library", topicId, content, eventDate });
    await insertLesson(lesson);
    return lesson;
  });
}

export async function startCustomLesson(userId: string, input: { request: string; eventDate?: string; lastTime?: string }): Promise<Lesson> {
  return once(`custom:${userId}:${input.request}`, async () => {
    const [profile, vocab, mistakes] = await Promise.all([getProfile(userId), recentVocab(userId), mistakesForPrompt(userId)]);
    const content: LessonContent = await generateLessonContent(
      userId,
      { situation: input.request, lastTime: input.lastTime, profile, vocab, mistakes },
      env.openaiComplexModel,
      SITUATION_TIMEOUT_MS
    );
    const lesson = newLesson({ userId, kind: "situation", source: "generated", request: input.request, eventDate: input.eventDate, content });
    // Lets the chat coach bring it up. The learner can see and delete it on the Memory page.
    const memory = await addMemory(userId, `Preparing for: ${content.title}`, input.eventDate ? `${input.request} (on ${input.eventDate})` : input.request, "topic").catch(() => null);
    if (memory) lesson.memoryId = memory.id;
    await insertLesson(lesson);
    return lesson;
  });
}

/** The practice session a lesson belongs to. A lesson picked up after a break gets a new one. */
async function openSession(lesson: Lesson) {
  const open = lesson.sessionId ? await getSessionForUser(lesson.userId, lesson.sessionId) : null;
  if (open && !open.endedAt && !isStaleSession(open)) return open.id;
  const session = await createSession(lesson.userId, lesson.kind === "daily" ? "daily" : "quick");
  await updateLesson(lesson.userId, lesson.id, (current) => ({ ...current, sessionId: session.id }));
  return session.id;
}

/** Counts work on a lesson towards minutes and streaks. */
async function recordPractice(lesson: Lesson) {
  await recordLessonStep(await openSession(lesson));
}

export async function completeStep(userId: string, id: string, input: { step: LessonStep; correct: number; total: number }) {
  const lesson = await getLesson(userId, id);
  if (!lesson) return null;
  // Reading the introduction starts the clock, but is not practice.
  if (input.step === "brief") await openSession(lesson);
  else await recordPractice(lesson);
  // Repeating a finished step keeps the latest result.
  return updateLesson(userId, id, (item) => ({
    ...item,
    steps: { ...item.steps, [input.step]: { correct: Math.min(input.correct, input.total), total: input.total, at: new Date().toISOString() } }
  }));
}

/** Better wording alone is a suggestion. Only what was off or unclear counts as a mistake. */
async function rememberFeedback(lesson: Lesson, said: string, feedback: Feedback) {
  if (!feedback.better || (feedback.verdict !== "understood" && feedback.verdict !== "unclear")) return;
  await recordMistake(lesson.userId, { said, note: feedback.note, better: feedback.better, topic: lesson.content.title });
}

export async function rehearseLesson(userId: string, id: string, input: { turn: number; message: string }, signal?: AbortSignal) {
  const lesson = await getLesson(userId, id);
  if (!lesson) return null;
  // A retry after a lost reply, or a second tab, gets the saved conversation instead of a second paid turn.
  if (lesson.rehearsal.finished || lesson.rehearsal.turns.length !== input.turn || input.turn >= MAX_REHEARSAL_TURNS) return lesson;

  const [profile, mistakes] = await Promise.all([getProfile(userId), mistakesForPrompt(userId)]);
  const step = await rehearse(lesson, input.message, { profile, mistakes }, signal);
  await recordPractice(lesson);
  if (!step.turn.scripted) await rememberFeedback(lesson, input.message, step.turn.feedback);
  return updateLesson(userId, id, (item) => item.rehearsal.turns.length !== input.turn ? item : {
    ...item,
    rehearsal: { turns: [...item.rehearsal.turns, step.turn], goalsMet: step.goalsMet, finished: step.finished }
  });
}

export function restartRehearsal(userId: string, id: string) {
  return updateLesson(userId, id, (lesson) => ({ ...lesson, rehearsal: { turns: [], goalsMet: [], finished: false } }));
}

export async function submitWriting(userId: string, id: string, text: string, signal?: AbortSignal) {
  const lesson = await getLesson(userId, id);
  if (!lesson) return null;
  if (lesson.writing?.text === text && lesson.writing.feedback.verdict !== "compare") return lesson;
  const feedback = await checkWriting(lesson, text, signal);
  await recordPractice(lesson);
  await rememberFeedback(lesson, text, feedback);
  return updateLesson(userId, id, (item) => ({ ...item, writing: { text, feedback } }));
}

/** Phrases the learner has no card for yet, including one saved as a mistake. */
function reviewItems(lesson: Lesson, known: Set<string>) {
  return lesson.content.phrases.filter((item) => !known.has(hanOnly(item.hanzi))).map((item) => `${item.hanzi} (${pinyinText(item)}) - ${item.english}`);
}

/** Save the phrases, close the session and tick off the plan. Safe to repeat. */
export async function finishLesson(userId: string, id: string) {
  const lesson = await getLesson(userId, id);
  if (!lesson || lesson.completedAt) return lesson;
  if (!LESSON_STEPS.some((step) => step !== "brief" && lesson.steps[step])) return lesson;

  // Cards first: they are matched by content, so a retry after a failure cannot duplicate them.
  const known = new Set((await getAllCards(userId)).map((card) => hanOnly(card.prompt)));
  const saved = await addSrsCards(userId, reviewItems(lesson, known), { tags: [lesson.content.title] });
  const finished = await updateLesson(userId, id, (item) => item.completedAt ? item : {
    ...item, completedAt: new Date().toISOString(), savedCards: saved.length
  });
  const session = finished?.sessionId ? await getSessionForUser(userId, finished.sessionId) : null;
  if (!finished || !session) return finished;

  const summary = `Practised “${finished.content.title}”: ${finished.content.goals.join("; ")}.`;
  if (!session.endedAt) await endSession(session.id, estimateSessionDurationSec(session), summary, userId);
  if (finished.kind === "daily") await markPlanProgress(userId, { sessionId: session.id, summary });
  return finished;
}

const OUTCOMES: Record<ReflectionOutcome, string> = { well: "It went well", mixed: "It went partly well", hard: "It was hard" };

/** How the real situation went. Kept as a memory so the coach can follow it up. */
export async function reflectOnLesson(userId: string, id: string, input: { outcome: ReflectionOutcome; note: string }) {
  const updated = await updateLesson(userId, id, (lesson) => ({ ...lesson, reflection: { ...input, at: new Date().toISOString() } }));
  if (!updated) return null;
  const memory = await addMemory(userId, `How it went: ${updated.content.title}`, `${OUTCOMES[input.outcome]}.${input.note ? ` ${input.note}` : ""}`, "topic").catch(() => null);
  const previous = updated.memoryId;
  if (!memory) return updated;
  if (previous) await deleteMemory(userId, previous).catch(() => undefined);
  return updateLesson(userId, id, (lesson) => ({ ...lesson, memoryId: memory.id }));
}

export async function deleteLesson(userId: string, id: string) {
  const lesson = await getLesson(userId, id);
  if (!lesson) return false;
  if (lesson.memoryId) await deleteMemory(userId, lesson.memoryId).catch(() => undefined);
  return removeLesson(userId, id);
}
