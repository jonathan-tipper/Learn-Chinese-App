/** Safe to show in API responses. Never include provider or learner payloads. */
export class InferenceError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** Stable, machine-readable reason. */
    readonly code: string = "INFERENCE_ERROR",
    readonly retryAfterSec?: number
  ) {
    super(message);
    this.name = "InferenceError";
  }
}

export type SpendDenialCode = "SPEND_LIMIT" | "SPEND_CONCURRENCY" | "SPEND_STOPPED" | "SPEND_UNAVAILABLE";

/** The shared meter refused a paid call. Nothing was sent to the provider. */
export class SpendDeniedError extends InferenceError {
  constructor(code: SpendDenialCode, message: string, status: number, retryAfterSec?: number) {
    super(message, status, code, retryAfterSec);
  }
}
