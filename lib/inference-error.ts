/** Safe to show in API responses. Never include provider or learner payloads. */
export class InferenceError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "InferenceError";
  }
}
