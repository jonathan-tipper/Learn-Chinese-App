import OpenAI from "openai";
import type { Response as ModelResponse, ResponseCreateParamsNonStreaming, ResponseFormatTextJSONSchemaConfig } from "openai/resources/responses/responses";
import { env, isOpenAIEnabled } from "@/lib/env";
import { isTextModel, type TextModel } from "@/lib/models";
import { InferenceError } from "@/lib/inference-error";
import { type SpendContext, type SpendReceipt, withSpend } from "@/server/llm/spend";

export { zodTextFormat } from "openai/helpers/zod";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatCompletionOptions {
  spend: SpendContext;
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  maxTokens: number;
  format?: ResponseFormatTextJSONSchemaConfig;
  timeoutMs?: number;
  /** Less thinking than the configured default, for work the learner waits on. Complex model only. */
  effort?: "low";
  signal?: AbortSignal;
}

export interface TokenUsage {
  promptTokens: number;
  cachedTokens: number;
  cacheWriteTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface ChatCompletionResult {
  content: string;
  model: string;
  usage: TokenUsage;
  latencyMs: number;
}

// Standard USD per million tokens, with the default 30-minute cache lifetime.
const pricing = {
  "gpt-6-luna": { input: 0.10, cached: 0.01, write: 0.125, output: 0.50 },
  "gpt-6.1-terra": { input: 1, cached: 0.05, write: 1.25, output: 5 }
} satisfies Record<TextModel, { input: number; cached: number; write: number; output: number }>;

// max_output_tokens includes reasoning. Bound the extra allowance by effort.
const reasoningAllowance = { none: 0, low: 1024, high: 4096, xhigh: 6144 } as const;

/** Largest prompt sent to the provider, across every caller. */
export const MAX_INPUT_BYTES = 128 * 1024;

/**
 * Most a call can cost, in micro-USD. USD per million tokens is micro-USD per token. A token is
 * at least one UTF-8 byte, so bytes bound the input; the output bound includes reasoning.
 */
export function maxTextCostMicros(model: TextModel, inputBytes: number, maxTokens: number, effort?: "low") {
  const rate = pricing[model];
  const inputRate = Math.max(rate.input, rate.write);
  return Math.ceil(inputBytes * inputRate + (maxTokens + reasoningAllowance[effortFor(model, effort)]) * rate.output);
}

function effortFor(model: TextModel, requested?: "low") {
  return model === "gpt-6.1-terra" ? requested ?? env.openaiTerraReasoningEffort : "none";
}

export function estimateModelCostUsd(model: string, usage: TokenUsage) {
  const alias = model.replace(/-\d{4}-\d{2}-\d{2}$/, "");
  if (!isTextModel(alias)) throw new InferenceError("Unsupported OpenAI model.", 502);
  const rate = pricing[alias];
  const cached = Math.min(usage.cachedTokens, usage.promptTokens);
  const writes = Math.min(usage.cacheWriteTokens, usage.promptTokens - cached);
  const cost = (usage.promptTokens - cached - writes) * rate.input
    + cached * rate.cached + writes * rate.write + usage.completionTokens * rate.output;
  return Number((cost / 1_000_000).toFixed(6));
}

export function openAIClient() {
  if (!isOpenAIEnabled()) throw new InferenceError("OpenAI is not configured on this server.", 503);
  return new OpenAI({
    apiKey: env.openaiApiKey,
    baseURL: "https://api.openai.com/v1",
    maxRetries: 0,
    logLevel: "off"
  });
}

function reportedUsage(usage: ModelResponse["usage"]): TokenUsage | null {
  if (!usage) return null;
  return {
    promptTokens: usage.input_tokens,
    cachedTokens: usage.input_tokens_details?.cached_tokens ?? 0,
    cacheWriteTokens: usage.input_tokens_details?.cache_write_tokens ?? 0,
    completionTokens: usage.output_tokens,
    totalTokens: usage.total_tokens
  };
}

/** Charge whatever the provider reports, before deciding whether its content is usable. */
function chargeReportedUsage(receipt: SpendReceipt, response: ModelResponse | undefined, model: string) {
  const usage = reportedUsage(response?.usage);
  if (!usage) return;
  receipt.charge(Math.round(estimateModelCostUsd(response?.model || model, usage) * 1_000_000));
}

function completedResult(response: ModelResponse, options: ChatCompletionOptions, started: number): ChatCompletionResult {
  if (response.status !== "completed") throw new InferenceError("OpenAI did not complete the response.", 502);
  const messages = response.output.filter(item => item.type === "message");
  const parts = messages.flatMap(message => message.content);
  if (parts.some(part => part.type === "refusal")) {
    throw new InferenceError("The coach could not answer that request. Try rephrasing it.", 422);
  }
  const content = parts.map(part => part.type === "output_text" ? part.text : "").join("").trim();
  if (!content) throw new InferenceError("OpenAI returned an empty response.", 502);
  const promptTokens = Math.ceil(options.messages.reduce((sum, m) => sum + m.content.length, 0) / 4);
  const completionTokens = Math.ceil(content.length / 4);
  return {
    content,
    model: response.model || options.model,
    usage: reportedUsage(response.usage) ?? {
      promptTokens, cachedTokens: 0, cacheWriteTokens: 0, completionTokens, totalTokens: promptTokens + completionTokens
    },
    latencyMs: Date.now() - started
  };
}

/** Translate Responses events to the existing tutor contract. Only a completed response can be saved. */
export async function chatComplete(options: ChatCompletionOptions, onDelta?: (text: string) => void): Promise<ChatCompletionResult> {
  const started = Date.now();
  if (options.signal?.aborted) throw new InferenceError("Request cancelled.", 408);
  if (!isTextModel(options.model)) throw new InferenceError("Unsupported OpenAI model.", 400);
  const client = openAIClient();
  const effort = effortFor(options.model, options.effort);
  const body = {
    model: options.model,
    input: options.messages,
    store: false,
    reasoning: { effort } as const,
    max_output_tokens: options.maxTokens + reasoningAllowance[effort],
    ...(effort === "none" ? { temperature: options.temperature } : {}),
    ...(options.format ? { text: { format: options.format } } : {})
  };

  // Everything the provider reads as input, including the response schema.
  const inputBytes = Buffer.byteLength(JSON.stringify([body.input, options.format ?? null]));
  if (inputBytes > MAX_INPUT_BYTES) {
    throw new InferenceError("That request is too long for the coach. Try a shorter one.", 413, "INPUT_TOO_LARGE");
  }
  const reserveMicros = maxTextCostMicros(options.model, inputBytes, options.maxTokens, options.effort);
  return withSpend(options.spend, reserveMicros, options.signal, (receipt) => dispatch(client, body, options, receipt, started, onDelta));
}

async function dispatch(
  client: OpenAI,
  body: ResponseCreateParamsNonStreaming,
  options: ChatCompletionOptions,
  receipt: SpendReceipt,
  started: number,
  onDelta?: (text: string) => void
): Promise<ChatCompletionResult> {
  const timeout = AbortSignal.timeout(options.timeoutMs ?? 90_000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  try {
    if (!onDelta) {
      const response = await client.responses.create(body, { signal });
      chargeReportedUsage(receipt, response, options.model);
      return completedResult(response, options, started);
    }
    const stream = await client.responses.create({ ...body, stream: true }, { signal });
    for await (const event of stream) {
      switch (event.type) {
        case "response.output_text.delta":
          onDelta(event.delta);
          break;
        case "response.completed":
          chargeReportedUsage(receipt, event.response, options.model);
          return completedResult(event.response, options, started);
        case "response.failed":
        case "response.incomplete":
          chargeReportedUsage(receipt, event.response, options.model);
          throw new InferenceError("OpenAI did not complete the response. Try again.", 502);
        case "error":
          throw new InferenceError("OpenAI did not complete the response. Try again.", 502);
      }
    }
    throw new InferenceError("The coach’s response was interrupted. Try again.", 502);
  } catch (error) {
    if (error instanceof InferenceError) throw error;
    // Refused before any generation. Timeouts, disconnects and 5xx stay unknown.
    if (error instanceof OpenAI.APIError && [400, 401, 403, 404, 413, 422, 429].includes(error.status ?? 0)) receipt.release();
    if (options.signal?.aborted) throw new InferenceError("Request cancelled.", 408);
    if (timeout.aborted || error instanceof OpenAI.APIConnectionTimeoutError) {
      throw new InferenceError("OpenAI took too long to respond. Try again.", 504);
    }
    if (error instanceof OpenAI.APIError && error.status === 429) {
      throw new InferenceError("OpenAI is busy or has reached its usage limit. Try later.", 429);
    }
    // Provider errors can contain request details. Only propagate app-owned messages.
    throw new InferenceError("OpenAI could not process this request. Try again later.", 502);
  }
}

export function parseJsonObject<T = Record<string, unknown>>(text: string): T {
  return JSON.parse(text) as T;
}
