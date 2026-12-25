import { randomUUID } from "crypto";
import { readFileSync } from "fs";
import { join } from "path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const { client } = vi.hoisted(() => ({ client: { current: null as unknown } }));
vi.mock("@/lib/supabase", () => ({ getSupabaseServiceClient: () => client.current }));
vi.mock("@/lib/env", async (original) => ({ ...await original<typeof import("@/lib/env")>(), isSupabaseStoreEnabled: () => true }));

import type { Lesson } from "@/lib/lesson";
import { libraryLesson } from "@/server/lessons/library";
import { getDailyLesson, getLesson, insertLesson, listLessons, removeLesson, updateLesson } from "@/server/store/lessons";

// Runs the shipped migration in Postgres (WebAssembly, in memory) through the shipped adapter.
const migration = readFileSync(join(process.cwd(), "supabase/migrations/20261223000000_lessons.sql"), "utf8");
let db: PGlite;
let beforeUpdate: (() => Promise<unknown>) | null = null;

/** Just enough of the PostgREST query builder for the lesson adapter. */
function query() {
  const values: unknown[] = [];
  const where: string[] = [];
  let action: "select" | "insert" | "update" | "delete" = "select";
  let columns = "*";
  let written: Record<string, unknown> = {};
  let tail = "";
  let single = false;
  const bind = (value: unknown) => `$${values.push(value !== null && typeof value === "object" ? JSON.stringify(value) : value)}`;

  async function run() {
    if (action === "update" && beforeUpdate) {
      const interfere = beforeUpdate;
      beforeUpdate = null;
      await interfere();
    }
    const keys = Object.keys(written);
    const filter = where.length ? ` where ${where.join(" and ")}` : "";
    const build = {
      select: () => `select ${columns} from learn_chinese.lessons${filter}${tail}`,
      insert: () => `insert into learn_chinese.lessons (${keys.join(", ")}) values (${keys.map((key) => bind(written[key])).join(", ")})`,
      update: () => `update learn_chinese.lessons set ${keys.map((key) => `${key} = ${bind(written[key])}`).join(", ")}${filter} returning ${columns}`,
      delete: () => `delete from learn_chinese.lessons${filter} returning ${columns}`
    };
    try {
      const { rows } = await db.query(build[action](), values);
      return { data: single ? rows[0] ?? null : rows, error: null };
    } catch (error) {
      return { data: null, error };
    }
  }

  const builder = {
    select: (value: string) => { columns = value; return builder; },
    insert: (value: Record<string, unknown>) => { action = "insert"; written = value; return builder; },
    update: (value: Record<string, unknown>) => { action = "update"; written = value; return builder; },
    delete: () => { action = "delete"; return builder; },
    eq: (column: string, value: unknown) => { where.push(`${column} = ${bind(value)}`); return builder; },
    order: (column: string, { ascending }: { ascending: boolean }) => { tail += ` order by ${column} ${ascending ? "asc" : "desc"}`; return builder; },
    limit: (count: number) => { tail += ` limit ${count}`; return builder; },
    returns: () => builder,
    maybeSingle: () => { single = true; return builder; },
    then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) => run().then(resolve, reject)
  };
  return builder;
}

function lesson(userId: string, overrides: Partial<Lesson> = {}): Lesson {
  const now = new Date().toISOString();
  return {
    id: randomUUID(), userId, kind: "situation", source: "library", topicId: "taxi", content: libraryLesson("taxi")!,
    steps: {}, rehearsal: { turns: [], goalsMet: [], finished: false }, createdAt: now, updatedAt: now, revision: 1, ...overrides
  };
}
const done = { correct: 1, total: 1, at: "2026-12-23T10:00:00.000Z" };

describe("lessons migration", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec("create schema learn_chinese; create role anon; create role authenticated; create role service_role;");
    await db.exec(migration);
    await db.exec(migration); // safe to re-run
    client.current = { schema: () => ({ from: () => query() }) };
  }, 60_000);
  afterAll(() => db.close());

  it("round-trips a lesson and keeps it to its owner", async () => {
    const [learner, other] = [randomUUID(), randomUUID()];
    const item = lesson(learner);
    expect(await insertLesson(item)).toBe(true);
    expect(await getLesson(learner, item.id)).toEqual(item);
    expect(await getLesson(other, item.id)).toBeNull();
    expect(await listLessons(other)).toEqual([]);
    expect(await removeLesson(other, item.id)).toBe(false);
    expect(await removeLesson(learner, item.id)).toBe(true);
    expect(await listLessons(learner)).toEqual([]);
  });

  it("allows one daily lesson per learner and day, and many situations", async () => {
    const [learner, other] = [randomUUID(), randomUUID()];
    expect(await insertLesson(lesson(learner, { kind: "daily", lessonDate: "2026-12-23" }))).toBe(true);
    expect(await insertLesson(lesson(learner, { kind: "daily", lessonDate: "2026-12-23" }))).toBe(false);
    expect(await insertLesson(lesson(learner, { kind: "daily", lessonDate: "2026-12-24" }))).toBe(true);
    expect(await insertLesson(lesson(other, { kind: "daily", lessonDate: "2026-12-23" }))).toBe(true);
    expect(await insertLesson(lesson(learner))).toBe(true);
    expect(await insertLesson(lesson(learner))).toBe(true);
    expect((await getDailyLesson(learner, "2026-12-24"))?.lessonDate).toBe("2026-12-24");
  });

  it("keeps both changes when two tabs save at once", async () => {
    const learner = randomUUID();
    const item = lesson(learner);
    await insertLesson(item);
    beforeUpdate = () => updateLesson(learner, item.id, (current) => ({ ...current, steps: { ...current.steps, listen: done } }));
    const saved = await updateLesson(learner, item.id, (current) => ({ ...current, steps: { ...current.steps, speak: done } }));
    expect(saved?.steps).toEqual({ listen: done, speak: done });
    expect(saved?.revision).toBe(3);
    expect(await getLesson(learner, item.id)).toEqual(saved);
  });

  it("gives browser roles no access", async () => {
    const { rows } = await db.query<{ anon: boolean; authenticated: boolean; service: boolean; rls: boolean }>(`
      select has_table_privilege('anon', 'learn_chinese.lessons', 'select') as anon,
        has_table_privilege('authenticated', 'learn_chinese.lessons', 'select, insert, update, delete') as authenticated,
        has_table_privilege('service_role', 'learn_chinese.lessons', 'select') as service,
        (select relrowsecurity from pg_class where oid = 'learn_chinese.lessons'::regclass) as rls`);
    expect(rows[0]).toEqual({ anon: false, authenticated: false, service: true, rls: true });
  });
});
