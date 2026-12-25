import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as createLesson } from "@/app/api/lessons/route";
import { POST as score } from "@/app/api/speech/score/route";
import { POST as transcribe } from "@/app/api/speech/transcribe/route";
import { env } from "@/lib/env";
import type { Lesson } from "@/lib/lesson";
import { type PitchPoint, compareMelody, readTone, trackPitch, voiceRange } from "@/lib/pitch";
import { TONE_ADVICE, spokenToneRound } from "@/lib/spoken-tones";
import { MAX_SPEECH_SECONDS, SPEECH_RATE, encodeWav, wavSeconds } from "@/lib/wav";
import { createSession } from "@/server/store";
import { resetInMemoryStore } from "@/server/store/inMemory";
import * as lessons from "@/server/store/lessons";
import { installOpenAIMock } from "./helpers/openai-mock";

const USER = "11111111-1111-4111-8111-111111111111";

/** A buzzy voice gliding through the given pitches (Hz), with harmonics and a little noise. */
function voice(pitches: number[], seconds = 0.4, gaps: Array<[number, number]> = []) {
  const samples = new Float32Array(Math.round(seconds * SPEECH_RATE));
  let phase = 0;
  let noise = 1;
  for (let i = 0; i < samples.length; i++) {
    const at = (i / samples.length) * (pitches.length - 1);
    const hz = pitches[Math.floor(at)] + ((pitches[Math.floor(at) + 1] ?? pitches.at(-1)!) - pitches[Math.floor(at)]) * (at % 1);
    phase += (2 * Math.PI * hz) / SPEECH_RATE;
    noise = (noise * 16_807) % 2_147_483_647;
    const time = i / samples.length;
    const silent = gaps.some(([from, to]) => time >= from && time < to);
    samples[i] = silent ? 0 : 0.2 * (Math.sin(phase) + 0.6 * Math.sin(2 * phase) + 0.4 * Math.sin(3 * phase)) + (noise / 2_147_483_647 - 0.5) * 0.01;
  }
  return samples;
}

const TONES = { 1: [250, 250], 2: [170, 165, 190, 245], 3: [165, 140, 128, 125, 140], 4: [260, 245, 190, 130] } as const;
const say = (tone: keyof typeof TONES, scale = 1) => trackPitch(voice(TONES[tone].map((hz) => hz * scale)), SPEECH_RATE);

describe("pitch", () => {
  it.each([90, 150, 220, 400])("measures a steady %i Hz voice", (hz) => {
    const points = trackPitch(voice([hz, hz]), SPEECH_RATE);
    expect(points.length).toBeGreaterThan(20);
    for (const point of points) expect(55 * 2 ** (point.pitch / 12)).toBeCloseTo(hz, -1);
  });

  it("finds nothing in silence or a click", () => {
    expect(trackPitch(new Float32Array(SPEECH_RATE), SPEECH_RATE)).toEqual([]);
    expect(trackPitch(new Float32Array(10), SPEECH_RATE)).toEqual([]);
  });

  it("gives the same pitch at any recording rate", () => {
    const samples = voice([100, 100], 1);
    expect(trackPitch(samples, 48_000)[5].pitch - trackPitch(samples, SPEECH_RATE)[5].pitch).toBeCloseTo(12 * Math.log2(3), 0);
  });

  it.each([["low", 0.6], ["high", 1.2]])("reads all four tones in a %s voice", (_name, scale) => {
    const spoken = ([1, 2, 3, 4] as const).map((tone) => ({ tone, points: say(tone, scale) }));
    const range = voiceRange(spoken.flatMap((item) => item.points.map((point) => point.pitch)));
    expect(range).not.toBeNull();
    for (const { tone, points } of spoken) expect(readTone(points, range), `tone ${tone}`).toMatchObject({ tone, sure: true });
  });

  it("does not judge a voice it has barely heard, or a sound too short to have a tone", () => {
    expect(voiceRange(say(1).map((point) => point.pitch))).toBeNull();
    expect(readTone(say(1).slice(0, 5), null)).toBeNull();
  });

  it("compares melody by shape, not by height", () => {
    const coach = trackPitch(voice([250, 180, 240, 150], 1), SPEECH_RATE);
    const lower = trackPitch(voice([125, 90, 120, 75], 1.4), SPEECH_RATE);
    const flat = trackPitch(voice([180, 178, 181, 179], 1), SPEECH_RATE);
    const opposite = trackPitch(voice([150, 240, 180, 250], 1), SPEECH_RATE);
    expect(compareMelody(coach, lower)!.match).toBeGreaterThan(0.95);
    expect(compareMelody(coach, lower)!.movement).toBeCloseTo(1, 0);
    expect(compareMelody(coach, flat)!.movement).toBeLessThan(0.3);
    expect(compareMelody(coach, opposite)!.match).toBeLessThan(0);
    expect(compareMelody(coach, [] as PitchPoint[])).toBeNull();
  });
});

describe("spoken tone round", () => {
  it("covers every tone in the first four words, then again without repeats", () => {
    for (let round = 0; round < 20; round++) {
      const words = spokenToneRound();
      expect(words.slice(0, 4).map((word) => word.tone).sort()).toEqual([1, 2, 3, 4]);
      expect(words.slice(4).map((word) => word.tone).sort()).toEqual([1, 2, 3, 4]);
      expect(new Set(words.map((word) => word.hanzi)).size).toBe(8);
      for (const word of words) expect(TONE_ADVICE[word.tone].how).toBeTruthy();
    }
  });
});

describe("recordings", () => {
  const originalFetch = globalThis.fetch;
  const originalEnv = { ...env };
  beforeEach(() => {
    resetInMemoryStore();
    Object.assign(env, { openaiApiKey: "synthetic-key" });
    vi.stubEnv("ALLOW_DEV_AUTH_FALLBACK", "true");
    vi.stubEnv("SPEND_MONTHLY_LIMIT_USD", "1");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    Object.assign(env, originalEnv);
    globalThis.fetch = originalFetch;
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const post = (path: string, body: BodyInit, type: string) => new Request(`http://localhost${path}`, { method: "POST", headers: { "x-user-id": USER, "content-type": type }, body });
  const send = (body: BodyInit, query = "") => transcribe(post(`/api/speech/transcribe${query}`, body, "audio/wav"));
  const second = encodeWav(new Float32Array(SPEECH_RATE).fill(0.1));

  it("round-trips WAV length and rejects anything else", () => {
    expect(wavSeconds(second)).toBe(1);
    expect(wavSeconds(second.slice(0, 1000))).toBeNull();
    expect(wavSeconds(encodeWav(new Float32Array(100), 44_100))).toBeNull();
    expect(wavSeconds(new ArrayBuffer(3))).toBeNull();
  });

  it("returns simplified text and gives no hints for a set phrase", async () => {
    const forms: FormData[] = [];
    installOpenAIMock({ heard: " 我想賣睡覺。 ", onTranscribe: (form) => forms.push(form) });
    const response = await send(second);
    expect(await response.json()).toEqual({ transcript: "我想卖睡觉。" });
    expect(forms[0].get("model")).toBe("gpt-transcribe");
    expect(forms[0].getAll("languages[]")).toEqual(["zh", "en"]);
    expect([...forms[0].keys()].some((key) => /keyword|prompt/.test(key))).toBe(false);
  });

  it("expects a lesson's words, but only for its owner", async () => {
    const forms: FormData[] = [];
    installOpenAIMock({ onTranscribe: (form) => forms.push(form) });
    const created = await createLesson(post("/api/lessons", JSON.stringify({ topicId: "milk-tea" }), "application/json"));
    const { lesson } = await created.json() as { lesson: Lesson };
    await send(second, `?lesson=${lesson.id}`);
    expect(forms[0].getAll("keywords[]")).toContain("三分糖去冰");
    const stranger = new Request(`http://localhost/api/speech/transcribe?lesson=${lesson.id}`, {
      method: "POST", headers: { "x-user-id": "22222222-2222-4222-8222-222222222222", "content-type": "audio/wav" }, body: second
    });
    await transcribe(stranger);
    expect(forms[1].getAll("keywords[]")).toEqual([]);
  });

  it("still hears the learner when the lesson cannot be read", async () => {
    installOpenAIMock();
    expect((await send(second, "?lesson=not-an-id")).status).toBe(200);
    vi.spyOn(lessons, "getLesson").mockRejectedValue(new Error("down"));
    expect((await send(second, `?lesson=${USER}`)).status).toBe(200);
  });

  it("refuses long or malformed recordings before paying for them", async () => {
    const { fetchMock } = installOpenAIMock();
    expect((await send(encodeWav(new Float32Array((MAX_SPEECH_SECONDS + 2) * SPEECH_RATE)))).status).toBe(413);
    expect((await send("not audio")).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("records a measured tone as evidence for the coach", async () => {
    const session = await createSession(USER, "quick");
    const check = async (heardTone: number, target = "买") => {
      const response = await score(post("/api/speech/score", JSON.stringify({ target, heardTone, sessionId: session.id }), "application/json"));
      return { status: response.status, body: await response.json() };
    };
    expect((await check(3)).body).toMatchObject({ score: 100, weakAreas: [] });
    expect((await check(4)).body).toMatchObject({ score: 50, toneContrastsMissed: ["3/4"], weakAreas: ["tone pairs 3/4 contrast"] });
    expect((await check(4, "买卖")).status).toBe(400);
  });
});
