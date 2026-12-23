import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { langGraphDown } = vi.hoisted(() => ({ langGraphDown: { value: false } }));

// Lets a test force the sequential fallback graph, as when the checkpointer is unavailable.
vi.mock("@/server/agents/langgraphRuntime", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/agents/langgraphRuntime")>();
  return {
    ...actual,
    runTutorGraphWithLangGraph: (input: Parameters<typeof actual.runTutorGraphWithLangGraph>[0]) => {
      if (langGraphDown.value) throw new Error("checkpoint store unavailable: ECONNREFUSED");
      return actual.runTutorGraphWithLangGraph(input);
    }
  };
});

import { POST as chat } from "@/app/api/chat/route";
import { env } from "@/lib/env";
import {
  createSession,
  getSessionAgentUsage,
  getSessionForUser,
  listSessionMessages,
  logAgentRun
} from "@/server/store";
import { resetInMemoryStore } from "@/server/store/inMemory";
import { installOpenAIMock, mockResponse, mockStream, parseSseEvents } from "./helpers/openai-mock";

const userId = "11111111-1111-4111-8111-111111111111";
const headers = { "x-user-id": userId, "content-type": "application/json" };
const originalEnv = { ...env };
const originalFetch = globalThis.fetch;
const longMessage = "Teach me how to ask for tea politely.";

async function turn(sessionId: string, message = longMessage) {
  const response = await chat(new Request("http://localhost/api/chat", {
    method: "POST", headers, body: JSON.stringify({ sessionId, message })
  }));
  const events = response.status === 200 ? parseSseEvents(await response.text()) : [];
  return { status: response.status, final: events.find((event) => event.type === "final") as Record<string, unknown> | undefined };
}

describe("per-turn usage accounting", () => {
  beforeEach(() => {
    resetInMemoryStore();
    langGraphDown.value = false;
    Object.assign(env, { openaiApiKey: "synthetic-key", openaiSimpleModel: "gpt-6-luna", openaiComplexModel: "gpt-6.1-terra" });
    vi.stubEnv("ALLOW_DEV_AUTH_FALLBACK", "true");
    vi.stubEnv("SESSION_BUDGET_MAX_TOKENS", "12000");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    Object.assign(env, originalEnv);
    globalThis.fetch = originalFetch;
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("records 400, 800, 1,200 … 3,200 tokens on the fallback graph and finishes turn 8 under the limit", async () => {
    langGraphDown.value = true;
    const { calls } = installOpenAIMock();
    const session = await createSession(userId, "daily");

    for (let n = 1; n <= 8; n++) {
      const { status, final } = await turn(session.id);
      expect(status).toBe(200);
      expect(final).toMatchObject({ budget: { projectedTokens: n * 400 } });
      expect(await getSessionAgentUsage(userId, session.id)).toMatchObject({ tokens: n * 400 });
    }
    expect(calls).toHaveLength(16);
    expect(vi.mocked(console.warn).mock.calls.some(([message]) => String(message).includes("sequential fallback"))).toBe(true);

    // A short turn has no curator call, so it adds only the tutor's 200 tokens.
    const short = await turn(session.id, "Tea");
    expect(short.final).toMatchObject({ budget: { projectedTokens: 3_400 } });
    expect(await getSessionAgentUsage(userId, session.id)).toMatchObject({ tokens: 3_400 });
  });

  it("records a repeated write of one attempt once and a genuine second attempt once", async () => {
    const session = await createSession(userId, "daily");
    const runId = "44444444-4444-4444-8444-444444444444";
    const run = {
      userId, sessionId: session.id, runId, attempt: 1, nodeName: "TutorResponse",
      provider: "openai:gpt-6-luna", tokens: 200, latencyMs: 10, costEstimate: 0.0001
    };

    await logAgentRun(run);
    await logAgentRun(run);
    expect(await getSessionAgentUsage(userId, session.id)).toMatchObject({ tokens: 200 });

    await logAgentRun({ ...run, attempt: 2 });
    await logAgentRun({ ...run, attempt: 2 });
    expect(await getSessionAgentUsage(userId, session.id)).toMatchObject({ tokens: 400 });

    // Another turn reusing a node name is a different run, not a duplicate.
    await logAgentRun({ ...run, runId: "55555555-5555-4555-8555-555555555555" });
    expect(await getSessionAgentUsage(userId, session.id)).toMatchObject({ tokens: 600 });
  });

  it("accounts for a strict retry after malformed tutor JSON as a second attempt", async () => {
    const { fetchMock, calls } = installOpenAIMock();
    const respond = fetchMock.getMockImplementation()!;
    let tutorCalls = 0;
    fetchMock.mockImplementation(async (input, init) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      if (body.stream && tutorCalls++ === 0) {
        calls.push(body);
        const malformed = mockResponse("{\"answer\": \"half a lesson", body.model);
        return mockStream([
          { type: "response.output_text.delta", delta: "{\"answer\": \"half a lesson" },
          { type: "response.completed", response: malformed }
        ]);
      }
      return respond(input, init);
    });

    const session = await createSession(userId, "daily");
    const { status, final } = await turn(session.id);
    expect(status).toBe(200);
    // Tutor attempt 1 (malformed) + tutor attempt 2 (strict retry) + curator: 3 × 200.
    expect(calls).toHaveLength(3);
    expect(final).toMatchObject({ budget: { projectedTokens: 600 } });
    expect(await getSessionAgentUsage(userId, session.id)).toMatchObject({ tokens: 600 });
  });

  it("rejects an over-budget turn without writing messages, activity or a model call", async () => {
    vi.stubEnv("SESSION_BUDGET_MAX_TOKENS", "1000");
    const { fetchMock } = installOpenAIMock();
    const session = await createSession(userId, "daily");

    expect((await turn(session.id)).status).toBe(200);
    const messagesBefore = await listSessionMessages(session.id);
    const activityBefore = (await getSessionForUser(userId, session.id))?.metrics?.lastActivityAt;
    const callsBefore = fetchMock.mock.calls.length;

    const rejected = await chat(new Request("http://localhost/api/chat", {
      method: "POST", headers, body: JSON.stringify({ sessionId: session.id, message: longMessage })
    }));
    expect(rejected.status).toBe(429);
    expect(await rejected.json()).toMatchObject({ code: "SESSION_BUDGET_LIMIT" });
    expect(await listSessionMessages(session.id)).toEqual(messagesBefore);
    expect((await getSessionForUser(userId, session.id))?.metrics?.lastActivityAt).toBe(activityBefore);
    expect(fetchMock.mock.calls.length).toBe(callsBefore);
    expect(await getSessionAgentUsage(userId, session.id)).toMatchObject({ tokens: 400 });
  });
});
