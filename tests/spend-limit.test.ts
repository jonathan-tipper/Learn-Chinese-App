import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const speech = vi.hoisted(() => ({ open: vi.fn(), transcript: "你好", usage: true, dropAfterSend: false }));
vi.mock("openai/realtime/ws", async () => {
  const { EventEmitter } = await import("node:events");
  return {
    OpenAIRealtimeWS: class extends EventEmitter {
      socket = new EventEmitter();
      close() {}
      constructor() {
        super();
        speech.open();
        queueMicrotask(() => this.emit("session.created", {}));
      }
      send(event: { type: string }) {
        if (event.type === "session.update") return void this.emit("session.updated", {});
        if (speech.dropAfterSend) return void this.socket.emit("close");
        this.emit("response.output_audio.delta", { delta: "AAA=" });
        this.emit("response.output_audio_transcript.done", { transcript: speech.transcript });
        this.emit("response.done", { response: { status: "completed", usage: speech.usage
          ? { input_tokens: 10, output_tokens: 12, output_token_details: { audio_tokens: 10 }, total_tokens: 22 } : undefined } });
      }
    }
  };
});

import { GET as card } from "@/app/api/characters/[entry]/route";
import { POST as chat } from "@/app/api/chat/route";
import { POST as onboarding } from "@/app/api/onboarding/save/route";
import { GET as planGet, POST as planPost } from "@/app/api/plan/route";
import { GET as recap } from "@/app/api/progress/weekly-recap/route";
import { POST as sessionEnd } from "@/app/api/session/end/route";
import { POST as sessionStart } from "@/app/api/session/start/route";
import { GET as speaking } from "@/app/api/speaking/prompts/route";
import { GET as dueCards } from "@/app/api/srs/next/route";
import { POST as transcribe } from "@/app/api/speech/transcribe/route";
import { POST as tts } from "@/app/api/voice/tts/route";
import { env } from "@/lib/env";
import { parseSpendConfig } from "@/lib/spend-limit";
import { encodeWav } from "@/lib/wav";
import { chatComplete, MAX_INPUT_BYTES, maxTextCostMicros } from "@/server/llm/openai";
import * as store from "@/server/store";
import { resetInMemoryStore } from "@/server/store/inMemory";
import { setSpendStopped, settleSpend, spendRows } from "@/server/store/spendMemory";
import { installOpenAIMock, mockResponse, parseSseEvents } from "./helpers/openai-mock";

const originalEnv = { ...env };
const originalFetch = globalThis.fetch;
const message = "Teach me how to ask for tea politely.";
let userId: string;
let learner = 0;

function request(path: string, method = "GET", body?: unknown, signal?: AbortSignal) {
  return new Request(`http://localhost${path}`, {
    method, signal, headers: { "x-user-id": userId, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}
const recording = (user: string) => new Request("http://localhost/api/speech/transcribe", {
  method: "POST", headers: { "x-user-id": user, "content-type": "audio/wav" }, body: encodeWav(new Float32Array(16_000).fill(0.1))
});
const lookup = (query = "") => card(request(`/api/characters/x${query}`), { params: Promise.resolve({ entry: encodeURIComponent("茶") }) });
const onboardingBody = { goals: ["travel"], level: "beginner", timezone: "UTC", coachStyle: "friendly", minutesPerDay: 10 };

async function practised(ended = false) {
  const session = await store.createSession(userId, "daily");
  await store.appendMessage(session.id, "user", message);
  await store.appendMessage(session.id, "assistant", "请给我一杯茶。");
  if (ended) await store.endSession(session.id, 300, "Ordered tea", userId);
  return session;
}

/** Every route that can spend. `denied` is the status when the meter refuses. */
const routes: Array<{ name: string; denied: 200 | "error"; prepare?: () => Promise<unknown>; call: (prepared: unknown) => Promise<Response> | Response }> = [
  { name: "chat", denied: "error", prepare: () => store.createSession(userId, "daily"),
    call: (session) => chat(request("/api/chat", "POST", { sessionId: (session as { id: string }).id, message })) },
  { name: "plan", denied: 200, call: () => planGet(request("/api/plan")) },
  { name: "plan regenerate", denied: "error", prepare: async () => {
    const spy = vi.spyOn(store, "reserveSpend").mockResolvedValueOnce("limit"); // seeds a template plan
    await planGet(request("/api/plan"));
    spy.mockRestore();
  }, call: () => planPost(request("/api/plan", "POST")) },
  { name: "onboarding", denied: 200, call: () => onboarding(request("/api/onboarding/save", "POST", onboardingBody)) },
  { name: "session end summary", denied: 200, prepare: () => practised(),
    call: (session) => sessionEnd(request("/api/session/end", "POST", { sessionId: (session as { id: string }).id, durationSec: 60 })) },
  { name: "abandoned session summary", denied: 200, prepare: async () => {
    vi.setSystemTime(Date.now() - 24 * 60 * 60 * 1000);
    await practised();
    vi.setSystemTime(Date.now() + 24 * 60 * 60 * 1000);
  }, call: () => sessionStart(request("/api/session/start", "POST", { mode: "daily" })) },
  { name: "character card", denied: "error", call: () => lookup() },
  { name: "speaking prompts", denied: 200, call: () => speaking(request("/api/speaking/prompts")) },
  { name: "speaking prompts refresh", denied: "error", call: () => speaking(request("/api/speaking/prompts?refresh=1")) },
  { name: "weekly recap", denied: 200, prepare: () => practised(true), call: () => recap(request("/api/progress/weekly-recap")) },
  { name: "speech", denied: "error", call: () => tts(request("/api/voice/tts", "POST", { text: "你好" })) },
  { name: "transcription", denied: "error", call: () => transcribe(recording(userId)) }
];

describe("shared spend limit", () => {
  beforeEach(() => {
    resetInMemoryStore();
    // Some agents cache per learner for the life of the process.
    userId = `11111111-1111-4111-8111-${String(++learner).padStart(12, "0")}`;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-22T12:00:00.000Z"));
    Object.assign(env, { openaiApiKey: "synthetic-key" });
    Object.assign(speech, { transcript: "你好", usage: true, dropAfterSend: false });
    speech.open.mockClear();
    vi.stubEnv("ALLOW_DEV_AUTH_FALLBACK", "true");
    vi.stubEnv("SPEND_DAILY_LIMIT_USD", "1");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    Object.assign(env, originalEnv);
    globalThis.fetch = originalFetch;
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe.each(routes)("$name", ({ name, denied, prepare, call }) => {
    it("reserves before calling the provider and leaves nothing outstanding", async () => {
      const { fetchMock } = installOpenAIMock();
      const prepared = await prepare?.();
      const response = await call(prepared);
      expect(response.status).toBe(200);
      await response.text();
      // The SDK also probes the fetch implementation itself before sending a file.
      const calls = fetchMock.mock.calls.filter(([url]) => String(url).startsWith("https:")).length + speech.open.mock.calls.length;
      expect(calls).toBeGreaterThan(0);
      expect(spendRows()).toHaveLength(calls);
      expect(spendRows().every((row) => row.status === "settled" && row.chargedMicros! > 0 && row.chargedMicros! <= row.reservedMicros)).toBe(true);
    });

    it.each([
      ["the meter is unavailable", "SPEND_UNAVAILABLE", 503, () => { vi.spyOn(store, "reserveSpend").mockRejectedValue(new Error("private database detail")); }],
      ["the limits are invalid", "SPEND_UNAVAILABLE", 503, () => { vi.stubEnv("SPEND_DAILY_LIMIT_USD", "lots"); }],
      ["the shared stop is on", "SPEND_STOPPED", 503, () => setSpendStopped(true)],
      ["the environment stop is on", "SPEND_STOPPED", 503, () => { vi.stubEnv("SPEND_STOP", "true"); }],
      ["the allowance is used up", "SPEND_LIMIT", 429, () => { vi.stubEnv("SPEND_DAILY_LIMIT_USD", "0.000001"); }]
    ])("makes no provider call when %s", async (_reason, code, status, block) => {
      const { fetchMock } = installOpenAIMock();
      const prepared = await prepare?.();
      block();
      const response = await call(prepared);
      const text = await response.text();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(speech.open).not.toHaveBeenCalled();
      expect(spendRows()).toEqual([]);
      expect(text).not.toContain("private database detail");
      if (denied === 200) {
        expect(response.status, name).toBe(200);
      } else {
        expect(response.status, name).toBe(status);
        expect(JSON.parse(text).code).toBe(code);
        expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
      }
    });
  });

  it("admits exactly one of two sessions when there is room for one more turn", async () => {
    // Hold provider responses open so both turns compete for the same allowance.
    const { fetchMock } = installOpenAIMock();
    const respond = fetchMock.getMockImplementation()!;
    let release = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    fetchMock.mockImplementation(async (input, init) => { await gate; return respond(input, init); });
    const sessions = await Promise.all([store.createSession(userId, "daily"), store.createSession(userId, "ask")]);

    // Measure one tutor reservation, then allow one but not two.
    const probe = await chat(request("/api/chat", "POST", { sessionId: sessions[0].id, message: "Tea" }));
    await vi.waitFor(() => expect(spendRows()).toHaveLength(1));
    const [{ reservedMicros }] = spendRows();
    release();
    await probe.text();
    const spent = spendRows().reduce((sum, row) => sum + (row.chargedMicros ?? row.reservedMicros), 0);
    fetchMock.mockClear();
    vi.stubEnv("SPEND_DAILY_LIMIT_USD", String((spent + reservedMicros * 1.5) / 1_000_000));

    const second = await store.createSession(userId, "quick");
    const results = await Promise.all([sessions[1], second].map(async (session) => {
      const response = await chat(request("/api/chat", "POST", { sessionId: session.id, message: "Tea" }));
      return response.status === 200 ? parseSseEvents(await response.text()).at(-1) : response.json();
    }));
    expect(results.filter((result) => result.type === "final")).toHaveLength(1);
    expect(results.filter((result) => result.code === "SPEND_LIMIT")).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not save the learner's message when the turn is refused", async () => {
    installOpenAIMock();
    const session = await store.createSession(userId, "daily");
    vi.stubEnv("SPEND_STOP", "1");
    expect((await chat(request("/api/chat", "POST", { sessionId: session.id, message }))).status).toBe(503);
    expect(await store.listSessionMessages(session.id)).toEqual([]);
    // Unpaid commands still work.
    expect((await chat(request("/api/chat", "POST", { sessionId: session.id, message: "remember city: Leeds" }))).status).toBe(200);
  });

  it("keeps cached study and plans readable while stopped", async () => {
    const { fetchMock } = installOpenAIMock();
    expect((await lookup()).status).toBe(200);
    const plan = (await (await planGet(request("/api/plan"))).json()).plan;
    await store.addSrsCards(userId, ["茶 (chá) - tea"]);
    fetchMock.mockClear();
    setSpendStopped(true);

    expect(await (await lookup()).json()).toMatchObject({ cached: true, card: { entry: "茶" } });
    expect((await dueCards(request("/api/srs/next"))).status).toBe(200);
    expect((await planPost(request("/api/plan", "POST"))).status).toBe(503);
    expect((await (await planGet(request("/api/plan"))).json()).plan.id).toBe(plan.id);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("starts a new allowance after the UTC day rolls over", async () => {
    installOpenAIMock();
    vi.setSystemTime(new Date("2026-12-22T23:59:30.000Z"));
    vi.stubEnv("SPEND_DAILY_LIMIT_USD", "0.031"); // room for one phrase
    speech.usage = false;
    const say = () => tts(request("/api/voice/tts", "POST", { text: "你好" }));
    expect((await say()).status).toBe(200);
    const refused = await say();
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe("30");
    vi.setSystemTime(new Date("2026-12-23T00:00:01.000Z"));
    expect((await say()).status).toBe(200);
    expect((await say()).status).toBe(429);
  });

  describe("settlement", () => {
    const options = (extra = {}) => ({
      spend: { userId, purpose: "Test" }, model: "gpt-6-luna", maxTokens: 100,
      messages: [{ role: "user" as const, content: "Hello" }], ...extra
    });

    it("charges a success once, however often its receipt is retried", async () => {
      installOpenAIMock();
      const settle = vi.spyOn(store, "settleSpend");
      await chatComplete(options());
      const before = spendRows();
      expect(before).toMatchObject([{ status: "settled", chargedMicros: 52 }]); // 120 × 0.10 + 80 × 0.50
      const [key, charged] = settle.mock.calls[0];
      expect(settleSpend(key, charged)).toBe(false);
      expect(settleSpend(key, 9_999)).toBe(false);
      expect(spendRows()).toEqual(before);
    });

    it("keeps the answer and the full reservation if settlement fails", async () => {
      installOpenAIMock();
      vi.spyOn(store, "settleSpend").mockRejectedValue(new Error("private database detail"));
      await expect(chatComplete(options())).resolves.toMatchObject({ model: "gpt-6-luna" });
      expect(spendRows()).toMatchObject([{ status: "reserved", chargedMicros: null }]);
      const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
      expect(logged).toContain("spend_settlement_failed");
      expect(logged).not.toContain("private database detail");
    });

    it("charges reported usage for unusable content, and the maximum for an unknown outcome", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(Response.json({ ...mockResponse("half"), status: "incomplete" }));
      await expect(chatComplete(options())).rejects.toMatchObject({ status: 502 });
      globalThis.fetch = vi.fn().mockResolvedValue(Response.json({ error: { message: "down" } }, { status: 500 }));
      await expect(chatComplete(options())).rejects.toMatchObject({ status: 502 });
      const [reported, unknown] = spendRows();
      expect(reported).toMatchObject({ status: "settled", chargedMicros: 52 });
      expect(unknown).toMatchObject({ status: "unknown", chargedMicros: unknown.reservedMicros });
    });

    it("releases a request the provider rejected and one cancelled before dispatch", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(Response.json({ error: { message: "slow down" } }, { status: 429 }));
      await expect(chatComplete(options())).rejects.toMatchObject({ status: 429 });

      const { fetchMock } = installOpenAIMock();
      const cancel = new AbortController();
      const reserve = store.reserveSpend;
      vi.spyOn(store, "reserveSpend").mockImplementation(async (input) => { const decision = await reserve(input); cancel.abort(); return decision; });
      await expect(chatComplete(options({ signal: cancel.signal }))).rejects.toMatchObject({ status: 408 });
      expect(fetchMock).not.toHaveBeenCalled();
      expect(spendRows()).toMatchObject([{ status: "released" }, { status: "released" }]);
    });

    it("charges the maximum for a request cancelled in flight", async () => {
      const cancel = new AbortController();
      globalThis.fetch = vi.fn().mockImplementation(() => { cancel.abort(); return Promise.reject(new DOMException("aborted", "AbortError")); });
      await expect(chatComplete(options({ signal: cancel.signal }))).rejects.toMatchObject({ status: 408 });
      expect(spendRows()).toMatchObject([{ status: "unknown" }]);
    });

    it("counts a strict tutor retry as its own reservation", async () => {
      const { fetchMock } = installOpenAIMock({ tutor: "not a lesson" });
      const session = await store.createSession(userId, "daily");
      await (await chat(request("/api/chat", "POST", { sessionId: session.id, message }))).text();
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(spendRows()).toHaveLength(2);
    });

    it("charges speech for a wrong reading, and the maximum for a dropped connection", async () => {
      const say = () => tts(request("/api/voice/tts", "POST", { text: "你好" }));
      speech.transcript = "something else";
      expect((await say()).status).toBe(502);
      speech.dropAfterSend = true;
      expect((await say()).status).toBe(502);
      const [wrong, dropped] = spendRows();
      expect(wrong).toMatchObject({ status: "settled", chargedMicros: 211 });
      expect(dropped).toMatchObject({ status: "unknown", chargedMicros: dropped.reservedMicros });
    });
  });

  describe("bounds", () => {
    it("rejects unsupported models and voices before reserving", async () => {
      const { fetchMock } = installOpenAIMock();
      const session = await store.createSession(userId, "daily");
      const model = await chat(request("/api/chat", "POST", { sessionId: session.id, message, modelSelectionMode: "custom", customModel: "gpt-expensive" }));
      const voice = await tts(request("/api/voice/tts", "POST", { text: "你好", voiceId: "custom" }));
      expect([model.status, voice.status]).toEqual([400, 400]);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(speech.open).not.toHaveBeenCalled();
      expect(spendRows()).toEqual([]);
    });

    it("accepts the largest chat message and refuses one character more", async () => {
      const { fetchMock } = installOpenAIMock();
      const session = await store.createSession(userId, "daily");
      const send = (length: number) => chat(request("/api/chat", "POST", { sessionId: session.id, message: "茶".repeat(length) }));
      expect((await send(8001)).status).toBe(400);
      expect(fetchMock).not.toHaveBeenCalled();
      const largest = await send(8000);
      expect(parseSseEvents(await largest.text()).at(-1)).toMatchObject({ type: "final" });
    });

    it("accepts the longest phrase and refuses one character more", async () => {
      speech.transcript = "茶".repeat(1200);
      expect((await tts(request("/api/voice/tts", "POST", { text: "茶".repeat(1201) }))).status).toBe(400);
      expect(speech.open).not.toHaveBeenCalled();
      expect((await tts(request("/api/voice/tts", "POST", { text: "茶".repeat(1200) }))).status).toBe(200);
    });

    it("refuses oversized bodies and prompts", async () => {
      const { fetchMock } = installOpenAIMock();
      const body = await onboarding(request("/api/onboarding/save", "POST", { ...onboardingBody, padding: "x".repeat(64 * 1024) }));
      expect(body.status).toBe(413);
      await expect(chatComplete({
        spend: { userId, purpose: "Test" }, model: "gpt-6-luna", maxTokens: 100,
        messages: [{ role: "user", content: "x".repeat(MAX_INPUT_BYTES) }]
      })).rejects.toMatchObject({ status: 413, code: "INPUT_TOO_LARGE" });
      expect(fetchMock).not.toHaveBeenCalled();
      expect(spendRows()).toEqual([]);
    });

    it("includes Terra reasoning in the reservation", () => {
      Object.assign(env, { openaiTerraReasoningEffort: "high" });
      expect(maxTextCostMicros("gpt-6.1-terra", 1000, 1100)).toBe(1250 + (1100 + 4096) * 5);
      Object.assign(env, { openaiTerraReasoningEffort: "xhigh" });
      expect(maxTextCostMicros("gpt-6.1-terra", 1000, 1100)).toBe(1250 + (1100 + 6144) * 5);
      expect(maxTextCostMicros("gpt-6.1-terra", 1000, 1100, "low")).toBe(1250 + (1100 + 1024) * 5);
      expect(maxTextCostMicros("gpt-6-luna", 1000, 1100, "low")).toBe(125 + 550);
      expect(maxTextCostMicros("gpt-6-luna", 1000, 1100)).toBe(125 + 550);
    });
  });

  it("requires a stated limit when deployed", () => {
    expect(parseSpendConfig({}, true)).toBeNull();
    expect(parseSpendConfig({ SPEND_DAILY_LIMIT_USD: "0" }, true)).toBeNull();
    expect(parseSpendConfig({ SPEND_DAILY_LIMIT_USD: "0.5", SPEND_MAX_CONCURRENT: "1.5" }, true)).toBeNull();
    expect(parseSpendConfig({ SPEND_DAILY_LIMIT_USD: "0.5" }, true)).toEqual({ dailyLimitMicros: 500_000, maxConcurrent: 4, stopped: false });
    expect(parseSpendConfig({ SPEND_DAILY_LIMIT_USD: "0.5", SPEND_STOP: "yse" }, true)?.stopped).toBe(true);
    expect(parseSpendConfig({}, false)?.dailyLimitMicros).toBe(1_000_000);
  });
});
