import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getUser, probe } = vi.hoisted(() => ({ getUser: vi.fn(), probe: vi.fn() }));

// Synthetic Supabase clients: the auth client verifies tokens, the service client answers the
// readiness probe. No request leaves the process.
vi.mock("@/lib/supabase", () => ({
  getSupabaseAuthClient: () => ({ auth: { getUser } }),
  getSupabaseServiceClient: () => ({
    schema: (schema: string) => ({
      from: () => ({ select: () => ({ limit: () => probe(schema) }) })
    })
  })
}));

import { POST as chat } from "@/app/api/chat/route";
import { GET as health } from "@/app/api/health/route";
import { POST as onboardingSave } from "@/app/api/onboarding/save/route";
import { GET as profileGet } from "@/app/api/profile/route";
import { POST as sessionEnd } from "@/app/api/session/end/route";
import { POST as sessionStart } from "@/app/api/session/start/route";
import { env, isDevAuthFallbackEnabled, resolveRuntimeMode } from "@/lib/env";
import { resetReadinessCache } from "@/lib/readiness";
import { listSessionMessages, listSessionsByUser } from "@/server/store";
import { resetInMemoryStore } from "@/server/store/inMemory";
import { installOpenAIMock } from "./helpers/openai-mock";

const userId = "11111111-1111-4111-8111-111111111111";
const originalEnv = { ...env };
const originalFetch = globalThis.fetch;

const supabaseConfig = {
  supabaseUrl: "https://synthetic-project.supabase.example",
  supabaseAnonKey: "synthetic-anon",
  supabaseServiceRoleKey: "synthetic-service"
};

function demoRequest(path: string, method = "GET", body?: unknown, extraHeaders: Record<string, string> = {}) {
  return new Request(`http://localhost${path}`, {
    method,
    headers: { "x-user-id": userId, "content-type": "application/json", ...extraHeaders },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}

const onboardingBody = { goals: ["travel"], level: "beginner", timezone: "UTC", coachStyle: "friendly", minutesPerDay: 10 };

function deploy(mode: "production" | "preview") {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("VERCEL_ENV", mode);
  // Demo switches copied into a deployed environment must have no effect.
  vi.stubEnv("ALLOW_DEV_AUTH_FALLBACK", "true");
  vi.stubEnv("NEXT_PUBLIC_DEV_AUTH_BYPASS", "1");
}

describe("runtime modes", () => {
  it("treats only explicit local and test runs as non-deployed", () => {
    expect(resolveRuntimeMode({ NODE_ENV: "development" })).toBe("local");
    expect(resolveRuntimeMode({ NODE_ENV: "development", VERCEL_ENV: "development" })).toBe("local");
    expect(resolveRuntimeMode({ NODE_ENV: "test" })).toBe("test");
    expect(resolveRuntimeMode({ NODE_ENV: "production", VERCEL_ENV: "preview" })).toBe("preview");
    expect(resolveRuntimeMode({ NODE_ENV: "production", VERCEL_ENV: "production" })).toBe("production");
    expect(resolveRuntimeMode({ NODE_ENV: "production" })).toBe("production");
  });
});

describe("deployed write readiness", () => {
  beforeEach(() => {
    resetInMemoryStore();
    resetReadinessCache();
    Object.assign(env, originalEnv, { supabaseUrl: "", supabaseAnonKey: "", supabaseServiceRoleKey: "", openaiApiKey: "synthetic-key" });
    getUser.mockReset();
    probe.mockReset().mockResolvedValue({ error: null });
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    Object.assign(env, originalEnv);
    globalThis.fetch = originalFetch;
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    resetReadinessCache();
  });

  it.each(["production", "preview"] as const)(
    "%s with no settings refuses writes and inference with a stable 503 and creates nothing",
    async (mode) => {
      deploy(mode);
      const { fetchMock } = installOpenAIMock();
      expect(isDevAuthFallbackEnabled()).toBe(false);

      const responses = await Promise.all([
        onboardingSave(demoRequest("/api/onboarding/save", "POST", onboardingBody)),
        sessionStart(demoRequest("/api/session/start", "POST", { mode: "daily" })),
        chat(demoRequest("/api/chat", "POST", { sessionId: "33333333-3333-4333-8333-333333333333", message: "你好" })),
        sessionEnd(demoRequest("/api/session/end", "POST", { sessionId: "33333333-3333-4333-8333-333333333333", durationSec: 60 }))
      ]);

      for (const response of responses) {
        expect(response.status).toBe(503);
        expect(await response.json()).toEqual({
          error: "Saving is unavailable right now. Please try again later.",
          code: "SERVICE_UNAVAILABLE"
        });
      }
      expect(fetchMock).not.toHaveBeenCalled();
      expect(probe).not.toHaveBeenCalled();

      // Nothing reached process memory either: switching back to a test run finds no records.
      vi.unstubAllEnvs();
      expect(await listSessionsByUser(userId)).toEqual([]);
    }
  );

  it("production with auth but no service role key reports storage unavailable, not success", async () => {
    deploy("production");
    Object.assign(env, { supabaseUrl: supabaseConfig.supabaseUrl, supabaseAnonKey: supabaseConfig.supabaseAnonKey });
    const response = await profileGet(demoRequest("/api/profile", "GET", undefined, { authorization: "Bearer synthetic" }));
    expect(response.status).toBe(503);
    expect(getUser).not.toHaveBeenCalled();
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).toContain("storage_unconfigured");
    expect((await health()).status).toBe(503);
  });

  it("production with complete settings rejects a missing or unverified identity with 401", async () => {
    deploy("production");
    Object.assign(env, supabaseConfig);
    const { fetchMock } = installOpenAIMock();

    const noToken = await sessionStart(demoRequest("/api/session/start", "POST", { mode: "daily" }));
    expect(noToken.status).toBe(401);

    getUser.mockResolvedValue({ data: { user: null }, error: { message: "invalid JWT" } });
    const badToken = await chat(demoRequest("/api/chat", "POST", { sessionId: userId, message: "你好" }, { authorization: "Bearer forged" }));
    expect(badToken.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();

    const ready = await health();
    expect(ready.status).toBe(200);
    expect(await ready.json()).toEqual({ ready: true });
  });

  it("fails readiness for a wrong or malformed schema without naming it", async () => {
    deploy("production");
    Object.assign(env, supabaseConfig, { supabaseDbSchema: "learn_chinese_typo" });
    probe.mockResolvedValue({ error: { code: "PGRST106", message: "The schema must be one of the following: public" } });

    const response = await profileGet(demoRequest("/api/profile", "GET", undefined, { authorization: "Bearer synthetic" }));
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toContain("learn_chinese_typo");
    expect(probe).toHaveBeenCalledWith("learn_chinese_typo");
    expect(getUser).not.toHaveBeenCalled();

    const ready = await health();
    expect(ready.status).toBe(503);
    expect(await ready.json()).toEqual({ ready: false });

    resetReadinessCache();
    probe.mockClear();
    Object.assign(env, { supabaseDbSchema: "learn-chinese; drop" });
    expect((await health()).status).toBe(503);
    expect(probe).not.toHaveBeenCalled();
  });

  it("reports an unreachable database as unavailable and recovers once it answers", async () => {
    deploy("production");
    Object.assign(env, supabaseConfig);
    probe.mockRejectedValueOnce(new Error("fetch failed"));
    expect((await health()).status).toBe(503);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("fetch failed");

    resetReadinessCache();
    expect((await health()).status).toBe(200);
  });

  it("shares one probe between concurrent requests and caches a healthy result", async () => {
    deploy("production");
    Object.assign(env, supabaseConfig);
    await Promise.all([health(), health(), health()]);
    await health();
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it("still lets an explicit test run complete a lesson with the demo identity, memory store and mocks", async () => {
    const { fetchMock } = installOpenAIMock();
    expect(resolveRuntimeMode()).toBe("test");

    expect((await onboardingSave(demoRequest("/api/onboarding/save", "POST", onboardingBody))).status).toBe(200);
    const started = await sessionStart(demoRequest("/api/session/start", "POST", { mode: "daily" }));
    expect(started.status).toBe(200);
    const { sessionId } = await started.json() as { sessionId: string };

    const turn = await chat(demoRequest("/api/chat", "POST", { sessionId, message: "Teach me how to ask for tea politely." }));
    expect(turn.status).toBe(200);
    await turn.text();

    const ended = await sessionEnd(demoRequest("/api/session/end", "POST", { sessionId, durationSec: 300 }));
    expect(ended.status).toBe(200);
    expect(fetchMock).toHaveBeenCalled();
    expect((await listSessionMessages(sessionId)).map((message) => message.role)).toEqual(["user", "assistant"]);
    expect((await health()).status).toBe(200);
  });
});
