import OpenAI from "openai";
import type { Response as ModelResponse, ResponseFormatTextJSONSchemaConfig } from "openai/resources/responses/responses";
import { env, isOpenAIEnabled } from "@/lib/env";
import { isTextModel, type TextModel } from "@/lib/models";
import { InferenceError } from "@/lib/inference-error";

export { zodTextFormat } from "openai/helpers/zod";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatCompletionOptions {
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  maxTokens: number;
  format?: ResponseFormatTextJSONSchemaConfig;
  timeoutMs?: number;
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
const reasoningAllowance = { none: 0, high: 4096, xhigh: 6144 } as const;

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

function completedResult(response: ModelResponse, options: ChatCompletionOptions, started: number): ChatCompletionResult {
  if (response.status !== "completed") throw new InferenceError("OpenAI did not complete the response.", 502);
  const messages = response.output.filter(item => item.type === "message");
  const parts = messages.flatMap(message => message.content);
  if (parts.some(part => part.type === "refusal")) {
    throw new InferenceError("The coach could not answer that request. Try rephrasing it.", 422);
  }
  const content = parts.map(part => part.type === "output_text" ? part.text : "").join("").trim();
  if (!content) throw new InferenceError("OpenAI returned an empty response.", 502);
  const usage = response.usage;
  const promptTokens = usage?.input_tokens ?? Math.ceil(options.messages.reduce((sum, m) => sum + m.content.length, 0) / 4);
  const completionTokens = usage?.output_tokens ?? Math.ceil(content.length / 4);
  return {
    content,
    model: response.model || options.model,
    usage: {
      promptTokens,
      cachedTokens: usage?.input_tokens_details?.cached_tokens ?? 0,
      cacheWriteTokens: usage?.input_tokens_details?.cache_write_tokens ?? 0,
      completionTokens,
      totalTokens: usage?.total_tokens ?? promptTokens + completionTokens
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
  const timeout = AbortSignal.timeout(options.timeoutMs ?? 90_000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  const effort = options.model === "gpt-6.1-terra" ? env.openaiTerraReasoningEffort : "none";
  const body = {
    model: options.model,
    input: options.messages,
    store: false,
    reasoning: { effort } as const,
    max_output_tokens: options.maxTokens + reasoningAllowance[effort],
    ...(effort === "none" ? { temperature: options.temperature } : {}),
    ...(options.format ? { text: { format: options.format } } : {})
  };

  try {
    if (!onDelta) {
      const response = await client.responses.create(body, { signal });
      return completedResult(response, options, started);
    }
    const stream = await client.responses.create({ ...body, stream: true }, { signal });
    for await (const event of stream) {
      switch (event.type) {
        case "response.output_text.delta":
          onDelta(event.delta);
          break;
        case "response.completed":
          return completedResult(event.response, options, started);
        case "response.failed":
        case "response.incomplete":
        case "error":
          throw new InferenceError("OpenAI did not complete the response. Try again.", 502);
      }
    }
    throw new InferenceError("The coach’s response was interrupted. Try again.", 502);
  } catch (error) {
    if (error instanceof InferenceError) throw error;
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
