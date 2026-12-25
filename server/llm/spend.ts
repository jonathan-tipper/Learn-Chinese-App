import { randomUUID } from "crypto";
import { InferenceError, SpendDeniedError, type SpendDenialCode } from "@/lib/inference-error";
import { parseSpendConfig } from "@/lib/spend-limit";
import type { SpendDecision } from "@/server/store/contracts";
import { reserveSpend, settleSpend } from "@/server/store";

/** Who a paid call is for. Required by both provider adapters, so no call can skip the meter. */
export interface SpendContext {
  userId: string;
  purpose: string;
}

/** Longer than any provider timeout, so a live call never loses its slot. */
const RESERVATION_TTL_SECONDS = 300;

export interface SpendReceipt {
  /** Usage the provider reported, even when its content was unusable. */
  charge(micros: number): void;
  /** The provider definitely did no billable work. */
  release(): void;
  /** The provider may have done billable work: charge the full reservation unless it reports usage. */
  unknown(): void;
}

function secondsToNextUtcMonth(now = new Date()) {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  return Math.max(1, Math.ceil((next - now.getTime()) / 1000));
}

function denial(code: SpendDenialCode) {
  switch (code) {
    case "SPEND_LIMIT":
      return new SpendDeniedError(code, "You’ve reached this month’s coaching limit. Saved lessons and reviews still work. It resets on the 1st, at 00:00 UTC.", 429, secondsToNextUtcMonth());
    case "SPEND_CONCURRENCY":
      return new SpendDeniedError(code, "The coach is still working on your other requests. Try again in a moment.", 429, 10);
    case "SPEND_STOPPED":
      return new SpendDeniedError(code, "New coaching is paused right now. Saved lessons and reviews still work.", 503, 900);
    case "SPEND_UNAVAILABLE":
      return new SpendDeniedError(code, "New coaching is unavailable right now. Saved lessons and reviews still work.", 503, 60);
  }
}

const codes: Record<Exclude<SpendDecision, "admitted">, SpendDenialCode> = {
  limit: "SPEND_LIMIT",
  concurrency: "SPEND_CONCURRENCY",
  stopped: "SPEND_STOPPED",
  duplicate: "SPEND_UNAVAILABLE"
};

async function admit(context: SpendContext, amountMicros: number, operationKey: string, dryRun: boolean) {
  const refuse = (code: SpendDenialCode, reason: string): never => {
    console.warn(JSON.stringify({ event: "spend_denied", code, reason, purpose: context.purpose }));
    throw denial(code);
  };

  const config = parseSpendConfig();
  if (!config) return refuse("SPEND_UNAVAILABLE", "limits_not_configured");
  if (config.stopped) return refuse("SPEND_STOPPED", "env_stop");

  let decision: SpendDecision;
  try {
    decision = await reserveSpend({
      ...context,
      operationKey,
      amountMicros,
      monthlyLimitMicros: config.monthlyLimitMicros,
      maxConcurrent: config.maxConcurrent,
      ttlSeconds: RESERVATION_TTL_SECONDS,
      dryRun
    });
  } catch {
    // Fail closed. Database errors can name internals, so only the category is logged.
    return refuse("SPEND_UNAVAILABLE", "meter_unavailable");
  }
  if (decision !== "admitted") return refuse(codes[decision], decision);
}

/** Early check, so a route can refuse before it writes anything. The reservation still decides. */
export async function assertSpendAvailable(context: SpendContext, amountMicros: number) {
  await admit(context, amountMicros, randomUUID(), true);
}

/**
 * Reserve a conservative maximum, make one provider call, then settle once. Unless the call
 * reports usage or is known to be free, the outcome is unknown and the full reservation stands.
 */
export async function withSpend<T>(
  context: SpendContext,
  reserveMicros: number,
  signal: AbortSignal | undefined,
  run: (receipt: SpendReceipt) => Promise<T>
): Promise<T> {
  const operationKey = randomUUID();
  await admit(context, reserveMicros, operationKey, false);

  let charged: number | null = null;
  try {
    if (signal?.aborted) {
      charged = 0;
      throw new InferenceError("Request cancelled.", 408);
    }
    return await run({
      charge: (micros) => { charged = micros; },
      release: () => { charged = 0; },
      unknown: () => { charged = null; }
    });
  } finally {
    await settle(context, operationKey, reserveMicros, charged);
  }
}

async function settle(context: SpendContext, operationKey: string, reserved: number, charged: number | null) {
  if (charged !== null && charged > reserved) {
    console.error(JSON.stringify({ event: "spend_drift", purpose: context.purpose, reservedMicros: reserved, chargedMicros: charged }));
  }
  try {
    await settleSpend(operationKey, charged);
  } catch {
    // The reservation stays at its full amount, so the learner's answer need not fail.
    console.error(JSON.stringify({ event: "spend_settlement_failed", purpose: context.purpose, operationKey }));
  }
}
