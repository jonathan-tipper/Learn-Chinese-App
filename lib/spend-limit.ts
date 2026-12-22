import { isDeployedRuntime } from "@/lib/env";

export interface SpendConfig {
  dailyLimitMicros: number;
  maxConcurrent: number;
  stopped: boolean;
}

/** Used only by local and test runs. Deployed runs must state their own limit. */
const LOCAL_DAILY_LIMIT_USD = 1;
const DEFAULT_MAX_CONCURRENT = 4;

function positive(raw: string | undefined) {
  const value = Number(raw?.trim());
  return raw?.trim() && Number.isFinite(value) && value > 0 ? value : null;
}

/** Null when the limits are missing or invalid: paid requests must then be refused. */
export function parseSpendConfig(
  source: Record<string, string | undefined> = process.env,
  deployed = isDeployedRuntime(source)
): SpendConfig | null {
  const rawLimit = source.SPEND_DAILY_LIMIT_USD?.trim();
  const limitUsd = rawLimit ? positive(rawLimit) : deployed ? null : LOCAL_DAILY_LIMIT_USD;
  const rawConcurrent = source.SPEND_MAX_CONCURRENT?.trim();
  const maxConcurrent = rawConcurrent ? positive(rawConcurrent) : DEFAULT_MAX_CONCURRENT;
  const dailyLimitMicros = limitUsd === null ? 0 : Math.floor(limitUsd * 1_000_000);
  if (!Number.isSafeInteger(dailyLimitMicros) || dailyLimitMicros <= 0) return null;
  if (maxConcurrent === null || !Number.isInteger(maxConcurrent)) return null;
  // Anything except an explicit "off" stops spending, so a typo cannot leave it running.
  const stop = source.SPEND_STOP?.trim().toLowerCase() ?? "";
  return { dailyLimitMicros, maxConcurrent, stopped: !["", "0", "false", "no", "off"].includes(stop) };
}
