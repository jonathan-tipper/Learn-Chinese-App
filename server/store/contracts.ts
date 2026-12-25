export interface EndSessionOptions {
  /** Override the end timestamp (used when closing abandoned sessions retroactively). */
  endedAt?: string;
  autoClosed?: boolean;
  summaryGenerated?: boolean;
}

export interface SpendReservation {
  /** Identifies one provider dispatch. Never reused, even after the reservation expires. */
  operationKey: string;
  userId: string;
  purpose: string;
  amountMicros: number;
  monthlyLimitMicros: number;
  maxConcurrent: number;
  ttlSeconds: number;
  /** Check for room without reserving it. */
  dryRun?: boolean;
}

export const SPEND_DECISIONS = ["admitted", "limit", "concurrency", "stopped", "duplicate"] as const;
export type SpendDecision = typeof SPEND_DECISIONS[number];
