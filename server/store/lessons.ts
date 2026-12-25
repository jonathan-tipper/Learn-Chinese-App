import { env, isDeployedRuntime, isSupabaseStoreEnabled } from "@/lib/env";
import type { Lesson } from "@/lib/lesson";
import { ServiceUnavailableError } from "@/lib/readiness";
import { getSupabaseServiceClient } from "@/lib/supabase";
import { isMissingRelationError, warnOnceMissingRelation } from "@/server/store/errors";

/**
 * Lesson storage. Every write names the revision it read, so progress from two tabs is merged by
 * `updateLesson` rather than overwritten.
 */

interface LessonBackend {
  /** False when the learner already has a lesson for that day. */
  insert(lesson: Lesson): Promise<boolean>;
  get(userId: string, id: string): Promise<Lesson | null>;
  getDaily(userId: string, lessonDate: string): Promise<Lesson | null>;
  list(userId: string, limit: number): Promise<Lesson[]>;
  /** False when someone else wrote first. */
  replace(lesson: Lesson, expectedRevision: number): Promise<boolean>;
  remove(userId: string, id: string): Promise<boolean>;
}

const STATE_KEY = Symbol.for("learn-chinese.lessons");
function memory(): Map<string, Lesson> {
  const holder = globalThis as unknown as Record<symbol, Map<string, Lesson> | undefined>;
  return (holder[STATE_KEY] ??= new Map());
}

export function resetLessonMemory() {
  memory().clear();
}

const owned = (userId: string) => [...memory().values()].filter((lesson) => lesson.userId === userId);

const memoryBackend: LessonBackend = {
  async insert(lesson) {
    if (lesson.kind === "daily" && owned(lesson.userId).some((item) => item.kind === "daily" && item.lessonDate === lesson.lessonDate)) return false;
    memory().set(lesson.id, structuredClone(lesson));
    return true;
  },
  async get(userId, id) {
    const lesson = memory().get(id);
    return lesson?.userId === userId ? structuredClone(lesson) : null;
  },
  async getDaily(userId, lessonDate) {
    const lesson = owned(userId).find((item) => item.kind === "daily" && item.lessonDate === lessonDate);
    return lesson ? structuredClone(lesson) : null;
  },
  async list(userId, limit) {
    return owned(userId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, limit).map((lesson) => structuredClone(lesson));
  },
  async replace(lesson, expectedRevision) {
    const current = memory().get(lesson.id);
    if (current?.userId !== lesson.userId || current.revision !== expectedRevision) return false;
    memory().set(lesson.id, structuredClone(lesson));
    return true;
  },
  async remove(userId, id) {
    return memory().get(id)?.userId === userId && memory().delete(id);
  }
};

type LessonRow = { lesson_json: Lesson; revision: number };

function table() {
  return getSupabaseServiceClient().schema(env.supabaseDbSchema).from("lessons");
}

/** Learner work must not fall back to process memory, so a missing table is an outage. */
function raise(error: unknown): never {
  if (isMissingRelationError(error)) {
    warnOnceMissingRelation("lessons", error);
    throw new ServiceUnavailableError("schema_invalid");
  }
  throw error;
}

const fromRow = (row: LessonRow): Lesson => ({ ...row.lesson_json, revision: row.revision });

const supabaseBackend: LessonBackend = {
  async insert(lesson) {
    const { error } = await table().insert({
      id: lesson.id,
      user_id: lesson.userId,
      kind: lesson.kind,
      lesson_date: lesson.lessonDate ?? null,
      lesson_json: lesson,
      revision: lesson.revision,
      created_at: lesson.createdAt,
      updated_at: lesson.updatedAt
    });
    if (error?.code === "23505") return false;
    if (error) raise(error);
    return true;
  },
  async get(userId, id) {
    const { data, error } = await table().select("lesson_json, revision").eq("user_id", userId).eq("id", id).maybeSingle<LessonRow>();
    if (error) raise(error);
    return data ? fromRow(data) : null;
  },
  async getDaily(userId, lessonDate) {
    const { data, error } = await table().select("lesson_json, revision")
      .eq("user_id", userId).eq("kind", "daily").eq("lesson_date", lessonDate).maybeSingle<LessonRow>();
    if (error) raise(error);
    return data ? fromRow(data) : null;
  },
  async list(userId, limit) {
    const { data, error } = await table().select("lesson_json, revision")
      .eq("user_id", userId).order("updated_at", { ascending: false }).limit(limit).returns<LessonRow[]>();
    if (error) raise(error);
    return (data ?? []).map(fromRow);
  },
  async replace(lesson, expectedRevision) {
    const { data, error } = await table()
      .update({ lesson_json: lesson, revision: lesson.revision, updated_at: lesson.updatedAt })
      .eq("id", lesson.id).eq("user_id", lesson.userId).eq("revision", expectedRevision)
      .select("id").returns<Array<{ id: string }>>();
    if (error) raise(error);
    return (data ?? []).length > 0;
  },
  async remove(userId, id) {
    const { data, error } = await table().delete().eq("user_id", userId).eq("id", id).select("id").returns<Array<{ id: string }>>();
    if (error) raise(error);
    return (data ?? []).length > 0;
  }
};

function backend(): LessonBackend {
  if (isSupabaseStoreEnabled()) return supabaseBackend;
  if (isDeployedRuntime()) throw new ServiceUnavailableError("storage_unconfigured");
  return memoryBackend;
}

export const insertLesson = (lesson: Lesson) => backend().insert(lesson);
export const getLesson = (userId: string, id: string) => backend().get(userId, id);
export const getDailyLesson = (userId: string, lessonDate: string) => backend().getDaily(userId, lessonDate);
export const listLessons = (userId: string, limit = 50) => backend().list(userId, limit);
export const removeLesson = (userId: string, id: string) => backend().remove(userId, id);

const MAX_ATTEMPTS = 5;

/** Re-reads and re-applies `change` if another request wrote first. Null when the lesson is gone. */
export async function updateLesson(userId: string, id: string, change: (lesson: Lesson) => Lesson): Promise<Lesson | null> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const current = await backend().get(userId, id);
    if (!current) return null;
    const next = change(current);
    if (next === current) return current;
    const saved = { ...next, revision: current.revision + 1, updatedAt: new Date().toISOString() };
    if (await backend().replace(saved, current.revision)) return saved;
  }
  throw new ServiceUnavailableError("storage_unreachable");
}
