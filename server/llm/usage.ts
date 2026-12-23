import { logAgentRun } from "@/server/store";
import { estimateModelCostUsd, type ChatCompletionResult } from "./openai";

/** Log once at generation time, so cache hits and concurrent readers do not count again. */
export async function recordTextUsage(userId: string, nodeName: string, result: ChatCompletionResult) {
  await logAgentRun({
    userId,
    nodeName,
    provider: `openai:${result.model}`,
    tokens: result.usage.totalTokens,
    latencyMs: result.latencyMs,
    costEstimate: estimateModelCostUsd(result.model, result.usage)
  });
}
