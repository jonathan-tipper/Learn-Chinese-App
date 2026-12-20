import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { sendPushToUser } = vi.hoisted(() => ({ sendPushToUser: vi.fn() }));
vi.mock("@/server/push", () => ({ sendPushToUser }));

import { GET as dailyReminder } from "@/app/api/push/daily/route";
import { env } from "@/lib/env";
import type { Profile } from "@/lib/types";
import { getProfile, saveLearningPlan, saveProfile } from "@/server/store";
import { resetInMemoryStore } from "@/server/store/inMemory";

// Unique synthetic markers: none may appear in the routine response or captured output.
const MARKERS = {
  message: "MARKER-MSG-7f3a",
  endpoint: "https://push.invalid/MARKER-ENDPOINT-91c2",
  error: "MARKER-PROVIDER-ERR-55d0"
};

const learners = [
  "11111111-1111-4111-8111-111111111111",
  "22222222-2222-4222-8222-222222222222",
  "33333333-3333-4333-8333-333333333333"
];
const now = new Date("2026-12-20T19:30:00.000Z");
const originalEnv = { ...env };

function profile(userId: string, reminderHour = 19): Profile {
  return {
    userId, goals: ["family"], interests: [], level: "beginner", timezone: "UTC",
    coachStyle: "friendly", minutesPerDay: 10, reminderHour
  } as unknown as Profile;
}

async function seed(eligible: string[], others = 0) {
  for (const userId of eligible) {
    await saveProfile(profile(userId));
    await saveLearningPlan({
      id: `plan-${userId}`, userId, startDate: "2026-12-20", generatedAt: now.toISOString(), rationale: "",
      inputs: {},
      items: [{
        day: 1, date: "2026-12-20", title: MARKERS.message, canDo: `I can ${MARKERS.message}`, lessonFocus: "",
        reviewFocus: "", modalities: ["speaking"], reason: "", estimatedMinutes: 10, status: "planned"
      }]
    } as never);
  }
  for (let index = 0; index < others; index++) {
    await saveProfile(profile(`4444444${index}-4444-4444-8444-444444444444`, 8));
  }
}

async function run(query = "") {
  const response = await dailyReminder(new Request(`http://localhost/api/push/daily${query}`, {
    headers: { authorization: "Bearer cron-secret" }
  }));
  const text = await response.text();
  return { status: response.status, text, body: JSON.parse(text) as { outcome: string; counts: Record<string, number> } };
}

function captured() {
  return JSON.stringify([
    vi.mocked(console.error).mock.calls,
    vi.mocked(console.warn).mock.calls,
    vi.mocked(console.log).mock.calls
  ]);
}

function expectNoMarkers(text: string) {
  for (const marker of [...Object.values(MARKERS), ...learners]) expect(text).not.toContain(marker);
}

describe("daily reminder job output", () => {
  beforeEach(() => {
    resetInMemoryStore();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(now);
    Object.assign(env, { cronSecret: "cron-secret", vapidPublicKey: "pub", vapidPrivateKey: "priv", vapidSubject: "mailto:ops@example.invalid" });
    sendPushToUser.mockReset().mockResolvedValue({ attempted: 1, sent: 1, staleRemoved: 0 });
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    Object.assign(env, originalEnv);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("reports success with aggregate counts only", async () => {
    await seed(learners.slice(0, 2), 1);
    const { status, body, text } = await run();
    expect(status).toBe(200);
    expect(body).toEqual({ outcome: "success", counts: { considered: 3, eligible: 2, sent: 2, skipped: 0, failed: 0 } });
    expect(sendPushToUser.mock.calls[0][1].title).toContain(MARKERS.message); // the message was real
    expectNoMarkers(text);
    expect((await getProfile(learners[0]))?.lastReminderDate).toBe("2026-12-20");
  });

  it("treats no eligible learner as a legitimate green run", async () => {
    await seed([], 2);
    const { status, body } = await run();
    expect(status).toBe(200);
    expect(body).toEqual({ outcome: "no_eligible", counts: { considered: 2, eligible: 0, sent: 0, skipped: 0, failed: 0 } });
    expect(sendPushToUser).not.toHaveBeenCalled();
  });

  it("fails visibly when push delivery is not configured, without marking anyone", async () => {
    await seed(learners.slice(0, 1));
    Object.assign(env, { vapidPrivateKey: "" });
    const { status, body } = await run();
    expect(status).toBe(503);
    expect(body).toMatchObject({ outcome: "push_unconfigured", counts: { eligible: 1, sent: 0 } });
    expect(sendPushToUser).not.toHaveBeenCalled();
    expect((await getProfile(learners[0]))?.lastReminderDate).toBeUndefined();
  });

  it("reports a timeout among successes as a partial failure without provider detail", async () => {
    await seed(learners);
    sendPushToUser
      .mockResolvedValueOnce({ attempted: 1, sent: 1, staleRemoved: 0 })
      .mockRejectedValueOnce(Object.assign(new Error(`timeout contacting ${MARKERS.endpoint}: ${MARKERS.error}`), { code: "ETIMEDOUT" }))
      .mockResolvedValueOnce({ attempted: 0, sent: 0, staleRemoved: 0 });
    const { status, body, text } = await run();
    expect(status).toBe(502);
    expect(body).toEqual({ outcome: "partial_failure", counts: { considered: 3, eligible: 3, sent: 1, skipped: 1, failed: 1 } });
    expectNoMarkers(text);
    expectNoMarkers(captured());
  });

  it("reports a complete failure when every delivery fails", async () => {
    await seed(learners.slice(0, 2));
    sendPushToUser.mockResolvedValue({ attempted: 2, sent: 0, staleRemoved: 0 });
    const { status, body } = await run();
    expect(status).toBe(502);
    expect(body).toMatchObject({ outcome: "failed", counts: { sent: 0, failed: 2 } });
    expect((await getProfile(learners[0]))?.lastReminderDate).toBeUndefined();
  });

  it("counts devices that have all unsubscribed as skipped, not failed", async () => {
    await seed(learners.slice(0, 1));
    sendPushToUser.mockResolvedValue({ attempted: 2, sent: 0, staleRemoved: 2 });
    const { status, body } = await run();
    expect(status).toBe(200);
    expect(body).toMatchObject({ outcome: "success", counts: { skipped: 1, failed: 0 } });
  });

  it("reports a store failure generically", async () => {
    const store = await import("@/server/store");
    vi.spyOn(store, "listProfilesWithReminders").mockRejectedValue(new Error(`relation missing: ${MARKERS.error}`));
    const { status, body, text } = await run();
    expect(status).toBe(502);
    expect(body).toEqual({ outcome: "failed", counts: { considered: 0, eligible: 0, sent: 0, skipped: 0, failed: 0 } });
    expectNoMarkers(text);
    expectNoMarkers(captured());
  });

  it("performs no sends and leaves last-delivery state unchanged on a dry run", async () => {
    await seed(learners.slice(0, 2));
    const { status, body, text } = await run("?dryRun=1");
    expect(status).toBe(200);
    expect(body).toEqual({ outcome: "dry_run", counts: { considered: 2, eligible: 2, sent: 0, skipped: 0, failed: 0 } });
    expect(sendPushToUser).not.toHaveBeenCalled();
    expect((await getProfile(learners[0]))?.lastReminderDate).toBeUndefined();
    expectNoMarkers(text);

    // Also side-effect free when push is not configured.
    Object.assign(env, { vapidPublicKey: "" });
    expect((await run("?dryRun=1")).body.outcome).toBe("dry_run");
  });
});
