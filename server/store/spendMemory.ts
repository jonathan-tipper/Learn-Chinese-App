import type { SpendDecision, SpendReservation } from "@/server/store/contracts";

/**
 * Local and test counterpart of the spend limit migrations (20261222000000 and 20261225000000).
 * Each function is synchronous, so it is atomic within the process.
 */
interface Row {
  userId: string;
  billingDay: string;
  reservedMicros: number;
  chargedMicros: number | null;
  status: "reserved" | "settled" | "released" | "unknown";
  expiresAt: number;
}

const KEY = Symbol.for("learn-chinese.spend-meter");
function state() {
  const holder = globalThis as unknown as Record<symbol, { rows: Map<string, Row>; stopped: boolean } | undefined>;
  return holder[KEY] ??= { rows: new Map(), stopped: false };
}

const committed = (row: Row) => row.chargedMicros ?? row.reservedMicros;

export function reserveSpend(input: SpendReservation): SpendDecision {
  const { rows, stopped } = state();
  const now = Date.now();
  const billingDay = new Date(now).toISOString().slice(0, 10);
  const month = billingDay.slice(0, 7);
  if (stopped) return "stopped";
  if (rows.has(input.operationKey)) return "duplicate";

  const own = [...rows.values()].filter((row) => row.userId === input.userId);
  const active = own.filter((row) => row.status === "reserved" && row.expiresAt > now).length;
  if (active >= input.maxConcurrent) return "concurrency";

  const total = own.filter((row) => row.billingDay.slice(0, 7) === month).reduce((sum, row) => sum + committed(row), 0);
  if (total + input.amountMicros > input.monthlyLimitMicros) return "limit";

  if (!input.dryRun) {
    rows.set(input.operationKey, {
      userId: input.userId,
      billingDay,
      reservedMicros: input.amountMicros,
      chargedMicros: null,
      status: "reserved",
      expiresAt: now + input.ttlSeconds * 1000
    });
  }
  return "admitted";
}

export function settleSpend(operationKey: string, chargedMicros: number | null) {
  const row = state().rows.get(operationKey);
  if (!row || row.status !== "reserved") return false;
  row.chargedMicros = chargedMicros ?? row.reservedMicros;
  row.status = chargedMicros === null ? "unknown" : chargedMicros === 0 ? "released" : "settled";
  return true;
}

export function resetSpendMemory() {
  state().rows.clear();
  state().stopped = false;
}

/** Test helpers. */
export function setSpendStopped(stopped: boolean) {
  state().stopped = stopped;
}

export function spendRows() {
  return [...state().rows.values()].map((row) => ({ ...row }));
}
