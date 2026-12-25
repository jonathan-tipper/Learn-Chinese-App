import { env } from "@/lib/env";
import { getSupabaseServiceClient } from "@/lib/supabase";
import { SPEND_DECISIONS, type SpendDecision, type SpendReservation } from "@/server/store/contracts";

/** A meter that does not answer promptly counts as unavailable. */
const METER_TIMEOUT_MS = 5_000;

export async function reserveSpend(input: SpendReservation): Promise<SpendDecision> {
  const { data, error } = await getSupabaseServiceClient()
    .schema(env.supabaseDbSchema)
    .rpc("reserve_spend", {
      p_operation_key: input.operationKey,
      p_user_id: input.userId,
      p_purpose: input.purpose,
      p_amount_micros: input.amountMicros,
      p_monthly_limit_micros: input.monthlyLimitMicros,
      p_max_concurrent: input.maxConcurrent,
      p_ttl_seconds: input.ttlSeconds,
      p_dry_run: input.dryRun ?? false
    })
    .abortSignal(AbortSignal.timeout(METER_TIMEOUT_MS));
  if (error) throw error;
  const decision = SPEND_DECISIONS.find((value) => value === data);
  if (!decision) throw new Error("Unexpected spend meter response.");
  return decision;
}

export async function settleSpend(operationKey: string, chargedMicros: number | null) {
  const { data, error } = await getSupabaseServiceClient()
    .schema(env.supabaseDbSchema)
    .rpc("settle_spend", { p_operation_key: operationKey, p_charged_micros: chargedMicros })
    .abortSignal(AbortSignal.timeout(METER_TIMEOUT_MS));
  if (error) throw error;
  return data === true;
}
