import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as chat } from "@/app/api/chat/route";
import { POST as gradePost } from "@/app/api/srs/grade/route";
import { env } from "@/lib/env";
import { mistakeHints, readMistake } from "@/lib/review";
import type { SrsCard } from "@/lib/types";
import { openMistakes } from "@/server/lessons/mistakes";
import { buildReview, splitReading } from "@/server/lessons/review";
import { addSrsCards, createSession, getSessionForUser } from "@/server/store";
import { resetInMemoryStore } from "@/server/store/inMemory";
import { hasPractised } from "@/server/store/sessionActivity";
import { installOpenAIMock, tutorStructured } from "./helpers/openai-mock";

const card = (id: number, prompt: string, answer: string, extra: Partial<SrsCard> = {}): SrsCard => ({
  id: String(id), userId: "u", prompt, answer, hints: [], tags: [], ease: 2.5, interval: 1, nextDueAt: "2026-12-23T00:00:00.000Z", ...extra
});

describe("a card's own reading", () => {
  it.each([
    ["银行", "yínháng", ["yín", "háng"]],
    ["长", "zhǎng", ["zhǎng"]],
    ["绿茶", "lǜ chá", ["lǜ", "chá"]],
    ["西安", "Xī'ān", ["xī", "ān"]],
    ["在哪儿？", "zài nǎr?", ["zài", "nǎ", "r", ""]],
    ["一杯茶。", "yì bēi chá", ["yì", "bēi", "chá", ""]]
  ])("splits %s", (hanzi, reading, expected) => expect(splitReading(hanzi, reading)).toEqual(expected));

  it("refuses a reading that does not fit", () => {
    expect(splitReading("茶", "kāfēi")).toBeNull();
    expect(buildReview([card(1, "茶", "kāfēi — tea")], [])[0]).toMatchObject({ reading: "kāfēi", line: { pinyin: ["chá"] } });
  });
});

describe("choosing how to practise", () => {
  const deck = [
    card(1, "茶", "chá — tea"), card(2, "水", "shuǐ — water"), card(3, "咖啡", "kāfēi — coffee"),
    card(4, "牛奶", "niúnǎi — milk"), card(5, "冰", "bīng — ice"), card(6, "三分糖，去冰", "sān fēn táng qù bīng — 30% sugar, no ice")
  ];

  it("uses every skill in one round", () => {
    expect(new Set(buildReview(deck, deck).map((item) => item.kind))).toEqual(new Set(["listen", "say", "read", "write"]));
  });

  it("offers three meanings, only one of which can be right", () => {
    for (const offset of [0, 1, 2, 3, 4, 5]) {
      const cards = [...deck.slice(offset), ...deck.slice(0, offset)];
      const [item] = buildReview(cards, [...deck, card(7, "冰水", "bīng shuǐ — ice water")]);
      if (item.kind !== "listen") continue;
      expect(new Set(item.options).size).toBe(3);
      expect(item.options).toContain(item.line.english);
      expect(item.options!.filter((option) => option.includes(item.line.english))).toHaveLength(1);
    }
  });

  it("falls back to reading without enough other meanings, or without a meaning at all", () => {
    expect(buildReview([deck[0]], [deck[0]])[0].kind).toBe("read");
    expect(buildReview([card(1, "茶", "")], deck)[0].kind).toBe("read");
  });

  it("never asks for a whole phrase by hand", () => {
    const phrases = Array.from({ length: 10 }, (_, index) => card(index, "三分糖，去冰", `x — meaning ${String.fromCharCode(97 + index)}`));
    expect(buildReview(phrases, phrases).some((item) => item.kind === "write")).toBe(false);
  });

  it("always has a mistake said aloud, with what was said before", () => {
    const wrong = card(1, "三本书", "sān běn shū — three books", { tags: ["mistake"], hints: mistakeHints({ said: "三个书", note: "Books take 本." }) });
    expect(buildReview([wrong], deck)[0]).toMatchObject({ kind: "say", mistake: { said: "三个书", note: "Books take 本." } });
    expect(readMistake({ tags: [], hints: wrong.hints })).toBeUndefined();
  });
});

describe("grading", () => {
  const user = "11111111-1111-4111-8111-111111111111";
  beforeEach(() => { resetInMemoryStore(); vi.stubEnv("ALLOW_DEV_AUTH_FALLBACK", "true"); });
  afterEach(() => { vi.unstubAllEnvs(); });

  const grade = (body: Record<string, unknown>) => gradePost(new Request("http://localhost/api/srs/grade", {
    method: "POST", headers: { "content-type": "application/json", "x-user-id": user }, body: JSON.stringify(body)
  }));

  it("counts as practice for that learner's own session only", async () => {
    const [saved] = await addSrsCards(user, ["茶 (chá) - tea"]);
    const mine = await createSession(user, "quick");
    const other = "22222222-2222-4222-8222-222222222222";
    const theirs = await createSession(other, "quick");
    for (const session of [mine, theirs]) expect((await grade({ cardId: saved.id, grade: "good", sessionId: session.id })).status).toBe(200);
    expect(hasPractised((await getSessionForUser(user, mine.id))!)).toBe(true);
    expect(hasPractised((await getSessionForUser(other, theirs.id))!)).toBe(false);
  });
});

describe("Chat corrections", () => {
  const user = "11111111-1111-4111-8111-111111111111";
  const originalFetch = globalThis.fetch;
  const originalKey = env.openaiApiKey;
  beforeEach(() => {
    resetInMemoryStore();
    vi.stubEnv("ALLOW_DEV_AUTH_FALLBACK", "true");
    vi.stubEnv("SPEND_DAILY_LIMIT_USD", "1");
    Object.assign(env, { openaiApiKey: "synthetic-key" });
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
    Object.assign(env, { openaiApiKey: originalKey });
    vi.unstubAllEnvs();
  });

  it("are remembered and passed to the next reply", async () => {
    const { calls } = installOpenAIMock({ tutor: { ...tutorStructured, correction: { said: "我买了三个书", better: "我买了三本书。", betterEnglish: "I bought three books.", note: "Books take 本." } } });
    const session = await createSession(user, "daily");
    const ask = async (message: string) => (await chat(new Request("http://localhost/api/chat", {
      method: "POST", headers: { "content-type": "application/json", "x-user-id": user }, body: JSON.stringify({ sessionId: session.id, message })
    }))).text();
    await ask("我买了三个书");
    const [mistake] = await openMistakes(user);
    expect(mistake).toMatchObject({ prompt: "我买了三本书。" });
    expect(readMistake(mistake)).toEqual({ said: "我买了三个书", note: "Books take 本." });
    calls.length = 0;
    await ask("What next?");
    expect(JSON.stringify(calls)).toContain("我买了三个书 → 我买了三本书。");
  });
});
