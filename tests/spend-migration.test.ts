import { randomUUID } from "crypto";
import { readFileSync } from "fs";
import { join } from "path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { client } = vi.hoisted(() => ({ client: { current: null as unknown } }));
vi.mock("@/lib/supabase", () => ({ getSupabaseServiceClient: () => client.current }));

import { reserveSpend, settleSpend } from "@/server/store/spendSupabase";

// Runs the shipped migration in Postgres (WebAssembly) through the shipped adapter. PGlite has one
// connection, so this covers the SQL rules; it cannot prove the lock under parallel connections.
const [created, monthly] = ["20261222000000_shared_spend_limit", "20261225000000_monthly_spend_limit"]
  .map((name) => readFileSync(join(process.cwd(), `supabase/migrations/${name}.sql`), "utf8"));
const learner = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
let db: PGlite;

function reserve(overrides: Partial<Parameters<typeof reserveSpend>[0]> = {}) {
  return reserveSpend({
    operationKey: randomUUID(), userId: learner, purpose: "Test", amountMicros: 600,
    monthlyLimitMicros: 1000, maxConcurrent: 4, ttlSeconds: 300, ...overrides
  });
}

async function rows() {
  return (await db.query<{ status: string; charged_micros: number | null }>(
    "select status, charged_micros from learn_chinese.spend_reservations order by created_at"
  )).rows;
}

describe("shared spend migration", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec("create schema learn_chinese; create role anon; create role authenticated; create role service_role;");
    await db.exec(created);
    await db.exec(monthly);
    await db.exec(monthly); // safe to re-run
    client.current = {
      schema: () => ({
        rpc: (name: string, args: Record<string, unknown>) => ({
          abortSignal: async () => {
            const keys = Object.keys(args);
            const call = `select learn_chinese.${name}(${keys.map((key, i) => `${key} => $${i + 1}`).join(", ")}) as value`;
            try {
              return { data: (await db.query<{ value: unknown }>(call, Object.values(args))).rows[0].value, error: null };
            } catch (error) {
              return { data: null, error };
            }
          }
        })
      })
    };
  }, 60_000);

  beforeEach(async () => {
    await db.exec("delete from learn_chinese.spend_reservations; update learn_chinese.spend_controls set stopped = false;");
  });

  afterAll(() => db.close());

  it("admits exactly one of two simultaneous requests when there is room for one", async () => {
    expect((await Promise.all([reserve(), reserve()])).sort()).toEqual(["admitted", "limit"]);
    expect(await reserve({ userId: other })).toBe("admitted");
  });

  it("keeps one allowance all month and starts another on the 1st", async () => {
    expect(await reserve()).toBe("admitted");
    expect(await reserve()).toBe("limit");
    const move = (to: string) => db.exec(`update learn_chinese.spend_reservations set billing_day = ${to}`);
    const month = "date_trunc('month', now() at time zone 'UTC')::date";
    await move(month);
    expect(await reserve()).toBe("limit");
    await move(`(${month} + interval '1 month')::date - 1`);
    expect(await reserve()).toBe("limit");
    await move(`${month} - 1`);
    expect((await Promise.all([reserve(), reserve()])).sort()).toEqual(["admitted", "limit"]);
  });

  it("frees a released reservation and settles any receipt once", async () => {
    const key = randomUUID();
    await reserve({ operationKey: key });
    expect(await settleSpend(key, 0)).toBe(true);
    expect(await settleSpend(key, 500)).toBe(false);
    expect(await rows()).toEqual([{ status: "released", charged_micros: 0 }]);
    expect(await reserve()).toBe("admitted");
  });

  it("charges actual usage, and the full reservation when the outcome is unknown", async () => {
    const known = randomUUID();
    await reserve({ operationKey: known });
    await settleSpend(known, 100);
    const unknown = randomUUID();
    expect(await reserve({ operationKey: unknown })).toBe("admitted");
    await settleSpend(unknown, null);
    expect(await rows()).toEqual([
      { status: "settled", charged_micros: 100 }, { status: "unknown", charged_micros: 600 }
    ]);
    expect(await reserve({ amountMicros: 300 })).toBe("admitted");
    expect(await reserve({ amountMicros: 1 })).toBe("limit");
  });

  it("frees an expired slot, keeps its cost and never lets its key dispatch again", async () => {
    const key = randomUUID();
    await reserve({ operationKey: key, maxConcurrent: 1 });
    expect(await reserve({ amountMicros: 400, maxConcurrent: 1 })).toBe("concurrency");
    await db.exec("update learn_chinese.spend_reservations set expires_at = now() - interval '1 minute'");
    expect(await reserve({ operationKey: key, monthlyLimitMicros: 10_000 })).toBe("duplicate");
    expect(await reserve({ amountMicros: 401, maxConcurrent: 1 })).toBe("limit");
    expect(await reserve({ amountMicros: 400, maxConcurrent: 1 })).toBe("admitted");
  });

  it("checks without reserving on a dry run", async () => {
    expect(await reserve({ dryRun: true })).toBe("admitted");
    expect(await rows()).toEqual([]);
  });

  it("stops everyone, including when the control row is missing", async () => {
    await db.exec("update learn_chinese.spend_controls set stopped = true");
    expect(await reserve()).toBe("stopped");
    await db.exec("delete from learn_chinese.spend_controls");
    expect(await reserve()).toBe("stopped");
    await db.exec("insert into learn_chinese.spend_controls (singleton) values (1)");
    expect(await reserve()).toBe("admitted");
  });

  it("is callable by the server role only", async () => {
    const { rows: grants } = await db.query<{ role: string; run: boolean; settle: boolean; read: boolean }>(`
      select r as role,
        has_function_privilege(r, 'learn_chinese.reserve_spend(uuid,uuid,text,bigint,bigint,integer,integer,boolean)', 'execute') as run,
        has_function_privilege(r, 'learn_chinese.settle_spend(uuid,bigint)', 'execute') as settle,
        has_table_privilege(r, 'learn_chinese.spend_reservations', 'select') as read
      from unnest(array['anon', 'authenticated', 'service_role']) r`);
    expect(grants).toEqual([
      { role: "anon", run: false, settle: false, read: false },
      { role: "authenticated", run: false, settle: false, read: false },
      { role: "service_role", run: true, settle: true, read: true }
    ]);
  });
});
