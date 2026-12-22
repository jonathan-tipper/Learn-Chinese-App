import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as chat } from "@/app/api/chat/route";
import { GET as recap } from "@/app/api/progress/weekly-recap/route";
import { GET as models } from "@/app/api/models/route";
import { env } from "@/lib/env";
import { resolveTutorModel, TEXT_MODELS } from "@/lib/models";
import { generateTutorResponse } from "@/server/agents/tutorModel";
import { chatComplete, estimateModelCostUsd } from "@/server/llm/openai";
import { createSession, endSession, getSessionAgentUsage, listSessionMessages } from "@/server/store";
import { resetInMemoryStore } from "@/server/store/inMemory";
import { installOpenAIMock, mockResponse, mockStream, parseSseEvents } from "./helpers/openai-mock";

const userId = "11111111-1111-4111-8111-111111111111";
const headers = { "x-user-id": userId, "content-type": "application/json" };
const originalFetch = globalThis.fetch;
const originalEnv = { ...env };
const options = {
  spend: { userId, purpose: "Test" },
  messages: [{ role: "user" as const, content: "Hello" }],
  model: "gpt-6-luna",
  maxTokens: 100
};

function turn(sessionId: string, extra = {}) {
  return chat(new Request("http://localhost/api/chat", {
    method: "POST", headers,
    body: JSON.stringify({ sessionId, message: "Teach me how to ask for tea politely.", ...extra })
  }));
}

describe("OpenAI provider contract", () => {
  beforeEach(() => {
    resetInMemoryStore();
    Object.assign(env, {
      openaiApiKey: "synthetic-key", openaiSimpleModel: "gpt-6-luna",
      openaiComplexModel: "gpt-6.1-terra", openaiTerraReasoningEffort: "high"
    });
    vi.stubEnv("ALLOW_DEV_AUTH_FALLBACK", "true");
    vi.stubEnv("SESSION_BUDGET_MAX_TOKENS", "12000");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    Object.assign(env, originalEnv);
    globalThis.fetch = originalFetch;
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("uses the official Responses endpoint, a server key and strict answer-first JSON", async () => {
    const { calls, fetchMock } = installOpenAIMock();
    const result = await generateTutorResponse({
      userId,
      message: "Explain 的", verifyMode: true, memoryContext: [],
      modelPreferences: { preferredComplexModel: "retired-model" }
    });
    const request = new Request(...fetchMock.mock.calls[0]);
    expect(request.url).toBe("https://api.openai.com/v1/responses");
    expect(request.headers.get("authorization")).toBe("Bearer synthetic-key");
    expect(JSON.stringify(calls)).not.toContain("synthetic-key");
    expect(calls[0]).toMatchObject({
      model: "gpt-6.1-terra", store: false, max_output_tokens: 5196,
      reasoning: { effort: "high" },
      text: { format: { type: "json_schema", name: "mandarin_lesson", strict: true } }
    });
    expect(calls[0]).not.toHaveProperty("messages");
    expect(calls[0]).not.toHaveProperty("temperature");
    expect(JSON.stringify(calls[0].input)).toContain("Verify mode is ON");
    const { schema } = (calls[0].text as { format: { schema: { properties: object } } }).format;
    expect(Object.keys(schema.properties)[0]).toBe("answer");
    expect(result.usage.totalTokens).toBe(200);
    expect(result.costUsd).toBe(0.00052);
  });

  it("streams grammar lessons on Terra and keeps the same turn's memory work on Luna", async () => {
    const { calls } = installOpenAIMock();
    const session = await createSession(userId, "daily");
    const response = await turn(session.id, { message: "Give grammar examples using 把, with pinyin." });
    const events = parseSseEvents(await response.text());
    expect(events.some(event => event.type === "delta")).toBe(true);
    expect(events.at(-1)).toMatchObject({
      type: "final", model: "gpt-6.1-terra", budget: { estimatedProjectedCostUsd: 0.000572 }
    });
    expect(calls).toHaveLength(2);
    expect(calls[0]).toMatchObject({ model: "gpt-6.1-terra", stream: true, reasoning: { effort: "high" } });
    expect(calls[0]).not.toHaveProperty("temperature");
    expect(calls[1]).toMatchObject({ model: "gpt-6-luna", max_output_tokens: 320, reasoning: { effort: "none" } });
  });

  it("uses extra-high effort only for Terra, including custom model selection", async () => {
    Object.assign(env, { openaiTerraReasoningEffort: "xhigh" });
    const { calls } = installOpenAIMock();
    for (const customModel of ["gpt-6.1-terra", "gpt-6-luna"]) {
      await generateTutorResponse({ userId, message: "Tea", memoryContext: [], modelSelectionMode: "custom", customModel });
    }
    expect(calls[0]).toMatchObject({ model: "gpt-6.1-terra", reasoning: { effort: "xhigh" }, max_output_tokens: 7244 });
    expect(calls[0]).not.toHaveProperty("temperature");
    expect(calls[1]).toMatchObject({ model: "gpt-6-luna", reasoning: { effort: "none" }, max_output_tokens: 1100, temperature: 0.3 });
  });

  it("routes Mandarin grammar prompts to Terra and routine conversation to Luna", () => {
    expect(resolveTutorModel({ message: "请解释这个语法，给我两个例子。" }).model).toBe("gpt-6.1-terra");
    expect(resolveTutorModel({ message: "Translate ‘plant’ into Mandarin." }).model).toBe("gpt-6-luna");
    expect(resolveTutorModel({ message: "Roleplay ordering tea.", intent: "roleplay" }).model).toBe("gpt-6-luna");
  });

  it("uses the server defaults for old preferences and preserves supported choices", () => {
    const request = { message: "Tea", selectionMode: "simple" as const };
    expect(resolveTutorModel({ ...request, modelPreferences: { preferredSimpleModel: "legacy" } }).model).toBe("gpt-6-luna");
    expect(resolveTutorModel({ ...request, modelPreferences: { preferredSimpleModel: "gpt-6.1-terra" } }).model).toBe("gpt-6.1-terra");
    expect(resolveTutorModel({ ...request, selectionMode: "custom", customModel: "gpt-6.1-terra" }).model).toBe("gpt-6.1-terra");
  });

  it("refuses paid calls even when a development flag is copied into production", async () => {
    const { fetchMock } = installOpenAIMock();
    const session = await createSession(userId, "daily");
    vi.stubEnv("NODE_ENV", "production");
    // Without durable storage the readiness check refuses before identity; see deployed-readiness.test.ts.
    expect((await turn(session.id)).status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not pass a second malformed response through as a lesson", async () => {
    globalThis.fetch = vi.fn().mockImplementation(() => Promise.resolve(Response.json(mockResponse("bad payload"))));
    await expect(generateTutorResponse({ userId, message: "Hello", memoryContext: [] })).rejects.toMatchObject({
      name: "InferenceError", status: 502
    });
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  });

  it("rejects arbitrary model IDs before writing activity or making a paid call", async () => {
    const { fetchMock } = installOpenAIMock();
    const session = await createSession(userId, "daily");
    expect((await turn(session.id, { modelSelectionMode: "custom", customModel: "unapproved" })).status).toBe(400);
    expect(await listSessionMessages(session.id)).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("serves a curated catalogue locally and fails safely without a project key", async () => {
    const { fetchMock } = installOpenAIMock();
    Object.assign(env, { openaiApiKey: "" });
    const catalog = await models(new Request("http://localhost/api/models", { headers }));
    expect((await catalog.json()).models).toEqual(TEXT_MODELS);
    const session = await createSession(userId, "daily");
    expect((await turn(session.id)).status).toBe(503);
    expect(await listSessionMessages(session.id)).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("counts only this invocation for every checkpointed turn, including short turns", async () => {
    const { calls } = installOpenAIMock();
    const session = await createSession(userId, "daily");
    for (let n = 1; n <= 8; n++) {
      const response = await turn(session.id);
      expect(response.status).toBe(200);
      const last = parseSseEvents(await response.text()).at(-1);
      expect(last).toMatchObject({ type: "final", budget: { projectedTokens: n * 400 } });
      expect(await getSessionAgentUsage(userId, session.id)).toMatchObject({ tokens: n * 400 });
    }
    expect(calls).toHaveLength(16);
    const short = await turn(session.id, { message: "Tea" });
    await short.text();
    expect(await getSessionAgentUsage(userId, session.id)).toMatchObject({ tokens: 3400 });
  });

  it("skips the initial request if the learner has already disconnected", async () => {
    const { fetchMock } = installOpenAIMock();
    await expect(chatComplete({ ...options, signal: AbortSignal.abort() })).rejects.toMatchObject({ status: 408 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("handles streamed upstream errors and unexpected EOF without accepting partial lessons", async () => {
    for (const terminal of ["response.incomplete", "response.failed", "error", null]) {
      const events: unknown[] = [{ type: "response.output_text.delta", delta: "partial" }];
      if (terminal) events.push({ type: terminal, message: "private provider diagnostic" });
      globalThis.fetch = vi.fn().mockResolvedValue(mockStream(events));
      const onDelta = vi.fn();
      await expect(chatComplete(options, onDelta)).rejects.toMatchObject({ name: "InferenceError", status: 502 });
      expect(onDelta).toHaveBeenCalledWith("partial");
      expect(globalThis.fetch).toHaveBeenCalledOnce();
    }
  });

  it("does not leak provider errors or retry rate limits", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(Response.json({ error: { message: "private upstream data" } }, { status: 429 }));
    const session = await createSession(userId, "daily");
    const body = await (await turn(session.id)).text();
    expect(parseSseEvents(body).at(-1)?.type).toBe("error");
    expect(body).not.toContain("private upstream");
    expect(body).not.toContain("synthetic-key");
    expect(globalThis.fetch).toHaveBeenCalledOnce();
  });

  it("rejects refusals and reasoning-only content without exposing hidden text", async () => {
    for (const type of ["refusal", "reasoning_text"]) {
      const response = mockResponse("Private");
      response.output[0].content[0].type = type;
      globalThis.fetch = vi.fn().mockResolvedValue(Response.json(response));
      await expect(chatComplete(options)).rejects.toMatchObject({ status: type === "refusal" ? 422 : 502 });
    }
  });

  it("recognises snapshot prices and cached input tokens", () => {
    expect(estimateModelCostUsd("gpt-6-luna-2026-12-01", {
      promptTokens: 1000, cachedTokens: 400, cacheWriteTokens: 0, completionTokens: 200, totalTokens: 1200
    })).toBe(0.000164);
  });

  it("prices cache writes separately and counts reasoning output once", async () => {
    const response = {
      ...mockResponse("你好", "gpt-6.1-terra"),
      usage: {
        input_tokens: 1000, input_tokens_details: { cached_tokens: 400, cache_write_tokens: 200 },
        output_tokens: 200, output_tokens_details: { reasoning_tokens: 180 }, total_tokens: 1200
      }
    };
    globalThis.fetch = vi.fn().mockResolvedValue(Response.json(response));
    const result = await chatComplete({ ...options, model: "gpt-6.1-terra" });
    expect(result.usage.totalTokens).toBe(1200);
    expect(estimateModelCostUsd(result.model, result.usage)).toBe(0.00167);
  });

  it("routes weekly recaps through the same client and falls back when unavailable", async () => {
    const { calls } = installOpenAIMock();
    const session = await createSession(userId, "daily");
    await endSession(session.id, 120, "Practice", userId);
    const request = new Request("http://localhost/api/progress/weekly-recap", { headers });
    expect((await (await recap(request)).json()).recap).toContain("ordering tea");
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ model: "gpt-6-luna", store: false });
    Object.assign(env, { openaiApiKey: "" });
    expect((await (await recap(request)).json()).recap).toContain("2 minutes");
    expect(calls).toHaveLength(1);
  });
});
