import { existsSync } from "fs";
import { join } from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as lessonGet, POST as lessonPost, DELETE as lessonDelete } from "@/app/api/lessons/[id]/route";
import { GET as overviewGet, POST as lessonsPost } from "@/app/api/lessons/route";
import { POST as todayPost } from "@/app/api/lessons/today/route";
import { GET as srsNext } from "@/app/api/srs/next/route";
import { GET as strokesGet } from "@/app/strokes/[character]/route";
import { env } from "@/lib/env";
import { type Lesson, LESSON_STEPS, checkTyped, listeningOptions, pinyinText } from "@/lib/lesson";
import type { ReviewItem } from "@/lib/review";
import { normalizeLessonContent } from "@/server/agents/lessonCoach";
import { LIBRARY_TOPICS, libraryLesson } from "@/server/lessons/library";
import { toLine } from "@/server/lessons/line";
import { addSrsCards, computeProgressSummary, getAllCards, gradeCard, listMemories, listSessionsByUser } from "@/server/store";
import { resetInMemoryStore } from "@/server/store/inMemory";
import { ensureLearningPlan } from "@/server/agents/curriculumPlanner";
import { buildReminderMessage } from "@/server/agents/dailyReminder";
import { mockResponse, plannerPayload } from "./helpers/openai-mock";

const learner = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const originalFetch = globalThis.fetch;
const originalKey = env.openaiApiKey;
const setKey = (key: string) => { (env as { openaiApiKey: string }).openaiApiKey = key; };

const generated = {
  title: "Ask the landlord for a repair",
  scene: "Your kitchen tap leaks. You call your landlord.",
  partner: "Landlord",
  goals: ["Explain the problem", "Ask for a repair", "Agree a time"],
  tips: ["Send a photo first.", "Agree a day and a time."],
  phrases: [
    { hanzi: "水龙头漏水了。", english: "The tap is leaking.", note: "Say what is wrong first." },
    { hanzi: "您能找人来修吗？", english: "Could you get someone to fix it?", note: "Polite, but direct." },
    { hanzi: "明天上午行吗？", english: "Would tomorrow morning work?", note: "Swap in any time." }
  ],
  exchanges: [
    { heard: { hanzi: "喂，怎么了？", english: "Hello, what’s up?" }, cue: "Say the tap leaks", reply: { hanzi: "水龙头漏水了。", english: "The tap is leaking." } },
    { heard: { hanzi: "漏得厉害吗？", english: "Is it bad?" }, cue: "Say yes", reply: { hanzi: "挺厉害的。", english: "Pretty bad." } },
    { heard: { hanzi: "那我明天找人。", english: "I’ll get someone tomorrow." }, cue: "Agree", reply: { hanzi: "好，谢谢您。", english: "OK, thank you." } }
  ],
  reading: {
    title: "A message from the plumber",
    lines: [{ hanzi: "我明天十点到", english: "I arrive at ten tomorrow" }, { hanzi: "请留人在家", english: "Please have someone home" }, { hanzi: "修理费五十元", english: "The repair costs 50 yuan" }],
    question: "How much is it?", options: ["15 yuan", "50 yuan", "500 yuan"], answer: 1, explain: "五十元 is 50 yuan."
  },
  writing: { prompt: "Thank the landlord.", sample: { hanzi: "修好了，谢谢您！", english: "It’s fixed, thank you!" }, characters: ["修", "猫"] }
};

function request(path: string, method = "GET", body?: unknown, userId = learner) {
  return new Request(`http://localhost${path}`, {
    method,
    headers: { "x-user-id": userId, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
}
const params = (id: string) => ({ params: Promise.resolve({ id }) });

async function act(id: string, body: Record<string, unknown>, userId = learner) {
  const response = await lessonPost(request(`/api/lessons/${id}`, "POST", body, userId), params(id));
  return { status: response.status, lesson: (await response.json()).lesson as Lesson };
}
async function create(body: Record<string, unknown>) {
  const response = await lessonsPost(request("/api/lessons", "POST", body));
  return { status: response.status, lesson: (await response.json()).lesson as Lesson };
}

/** Answers each request with the next reply. An Error stands for an outage. */
function mockModel(...replies: unknown[]) {
  setKey("test-key");
  const bodies: Array<{ model: string; reasoning: { effort: string }; input: Array<{ role: string; content: string }> }> = [];
  globalThis.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)));
    const reply = replies.length > 1 ? replies.shift() : replies[0];
    if (reply instanceof Error) return Response.json({ error: { message: "down" } }, { status: 400 });
    return Response.json(mockResponse(JSON.stringify(reply)));
  }) as unknown as typeof fetch;
  return bodies;
}

beforeEach(() => {
  resetInMemoryStore();
  setKey("");
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  globalThis.fetch = originalFetch;
  setKey(originalKey);
});

describe("typed answers", () => {
  const line = toLine("三分糖，去冰。", "30% sugar, no ice.");

  it("accepts characters and every common way to type pinyin", () => {
    expect(checkTyped(line, "三分糖去冰")).toBe("exact");
    for (const typed of ["sān fēn táng, qù bīng", "san1 fen1 tang2 qu4 bing1", "sanfentang qubing", "San Fen Tang Qu Bing"]) {
      expect(checkTyped(line, typed), typed).toBe("pinyin");
    }
    expect(checkTyped(toLine("绿茶", "green tea"), "lu:4 cha2")).toBe("pinyin");
    expect(checkTyped(toLine("绿茶", "green tea"), "lvcha")).toBe("pinyin");
  });

  it("tells a wrong tone from a wrong answer", () => {
    expect(checkTyped(line, "san1 fen1 tang1 qu4 bing1")).toBe("tones");
    expect(checkTyped(line, "san fen tang")).toBe("different");
    expect(checkTyped(line, "五分糖，去冰")).toBe("different");
    expect(checkTyped(line, "no idea")).toBe("different");
  });
});

describe("pinyin", () => {
  it.each([
    ["我周六有空。", "wǒ zhōu liù yǒu kòng."],
    ["我想请一天假。", "wǒ xiǎng qǐng yì tiān jià."],
    ["你说得不错。", "nǐ shuō de bú cuò."],
    ["我得走了。", "wǒ děi zǒu le."],
    ["你在哪儿？", "nǐ zài nǎr?"],
    ["我们三个人。", "wǒ men sān ge rén."],
    ["嗨！", "hāi!"],
    ["想改个预约。", "xiǎng gǎi ge yù yuē."],
    ["这是我个人的。", "zhè shì wǒ gè rén de."],
    ["可能落在地铁上了。", "kě néng là zài dì tiě shàng le."],
    ["鞋子太大了。", "xié zi tài dà le."],
    ["烫发、染发", "tàng fà, rǎn fà"]
  ])("reads %s as spoken", (hanzi, expected) => {
    expect(pinyinText(toLine(hanzi, ""))).toBe(expected);
  });
});

describe("library", () => {
  it.each(LIBRARY_TOPICS.map((topic) => topic.id))("%s is complete and answerable", (id) => {
    const content = libraryLesson(id)!;
    const lines = [...content.phrases, ...content.exchanges.flatMap((item) => [item.heard, item.reply]), ...content.reading.lines, content.writing.sample];
    for (const line of lines) {
      const characters = Array.from(line.hanzi);
      expect(line.pinyin).toHaveLength(characters.length);
      characters.forEach((char, index) => expect(Boolean(line.pinyin[index]), `${char} in ${line.hanzi}`).toBe(/\p{Script=Han}/u.test(char)));
    }
    expect(content.goals).toHaveLength(3);
    expect(content.reading.options[content.reading.answer]).toBeTruthy();
    content.exchanges.forEach((exchange, index) => {
      const options = listeningOptions(content.exchanges, index);
      expect(new Set(options).size).toBe(3);
      expect(options).toContain(exchange.heard.english);
    });
    for (const char of content.writing.characters) {
      expect(lines.some((line) => line.hanzi.includes(char)), char).toBe(true);
      expect(existsSync(join(process.cwd(), "node_modules/hanzi-writer-data", `${char}.json`)), char).toBe(true);
    }
  });

  it("serves stroke data for single characters only", async () => {
    const get = (character: string) => strokesGet(new Request("http://localhost"), { params: Promise.resolve({ character }) });
    const found = await get("茶");
    expect(found.status).toBe(200);
    expect((await found.json()).strokes).toHaveLength(9);
    for (const bad of ["../package", "茶水", "a", "all"]) expect((await get(bad)).status, bad).toBe(404);
  });
});

describe("generated lessons", () => {
  it.each(LIBRARY_TOPICS.map((topic) => topic.id))("holds %s to the rules for written lessons", (id) => {
    expect(() => normalizeLessonContent(libraryLesson(id))).not.toThrow();
  });

  it("asks once more when a lesson is not usable", async () => {
    const bodies = mockModel({ ...generated, tips: ["先说你要什么。", "再说谢谢。"] }, generated);
    const { status, lesson } = await create({ request: "My tap leaks and I need to call the landlord" });
    expect(status).toBe(200);
    expect(lesson.content.tips).toEqual(generated.tips);
    expect(bodies).toHaveLength(2);
  });

  it("adds pinyin and only keeps writing characters from the lesson", () => {
    const content = normalizeLessonContent(generated);
    expect(content.phrases[0].pinyin.filter(Boolean)).toHaveLength(6);
    expect(content.writing.characters).toEqual(["修"]);
  });

  it.each([
    ["pinyin inside Chinese", { phrases: [{ ...generated.phrases[0], hanzi: "水龙头 (lóngtóu)" }, ...generated.phrases.slice(1)] }],
    ["advice written in Chinese", { tips: ["点单时直接说饮料名和大小就行，不用先说“我要”。", "Say when."] }],
    ["notes that slip into Chinese", { reading: { ...generated.reading, explain: "“冰美式”是 iced Americano，“大杯”是 large size；对应价格是 28 元。" } }],
    ["repeated reading options", { reading: { ...generated.reading, options: ["50", "50", "5"] } }],
    ["too few different lines to listen for", { exchanges: generated.exchanges.map((item) => ({ ...item, heard: generated.exchanges[0].heard })) }]
  ])("rejects %s", (_name, change) => {
    expect(() => normalizeLessonContent({ ...generated, ...change })).toThrow();
  });

  it("uses the complex model, keeps the request as data and remembers the situation until it is deleted", async () => {
    const bodies = mockModel(generated);
    const { lesson } = await create({ request: "Complain to my landlord about a leaking tap" });
    expect(lesson.source).toBe("generated");
    expect(bodies[0].model).toBe(env.openaiComplexModel);
    expect(bodies[0].reasoning.effort).toBe("low");
    expect(bodies[0].input.at(-1)!.content).toContain("<situation>Complain to my landlord about a leaking tap</situation>");
    expect(await listMemories(learner)).toHaveLength(1);

    expect((await lessonDelete(request(`/api/lessons/${lesson.id}`, "DELETE"), params(lesson.id))).status).toBe(200);
    expect(await listMemories(learner)).toHaveLength(0);
  });

  it("stores and remembers nothing when the lesson could not be written", async () => {
    mockModel({ nonsense: true });
    expect((await create({ request: "Complain to my landlord about a leaking tap" })).status).toBe(502);
    const overview = await (await overviewGet(request("/api/lessons"))).json();
    expect(overview.situations).toEqual([]);
    expect(await listMemories(learner)).toHaveLength(0);
  });

  it("rejects dates that are past or do not exist", async () => {
    for (const eventDate of ["2020-01-01", "2027-02-30", "soon"]) {
      expect((await create({ topicId: "milk-tea", eventDate })).status, eventDate).toBe(400);
    }
  });
});

describe("a lesson from start to finish", () => {
  it("works with no AI at all and saves the phrases once", async () => {
    const { lesson } = await create({ topicId: "milk-tea" });
    for (const step of LESSON_STEPS.slice(0, 4)) await act(lesson.id, { action: "step", step, correct: 2, total: 3 });

    const written = await act(lesson.id, { action: "write", text: "帮我买奶茶" });
    expect(written.lesson.writing!.feedback).toMatchObject({ verdict: "compare", better: { hanzi: lesson.content.writing.sample.hanzi } });
    await act(lesson.id, { action: "step", step: "write", correct: 1, total: 1 });

    let current = lesson;
    for (let turn = 0; !current.rehearsal.finished; turn++) {
      expect(turn).toBeLessThan(lesson.content.exchanges.length);
      const said = turn === 0 ? lesson.content.exchanges[0].reply.hanzi : "嗯";
      current = (await act(lesson.id, { action: "rehearse", turn, message: said })).lesson;
    }
    // Every line of the script is used, in order, then a goodbye.
    expect(current.rehearsal.turns.slice(0, -1).map((turn) => turn.partner.hanzi)).toEqual(lesson.content.exchanges.slice(1).map((item) => item.heard.hanzi));
    expect(current.rehearsal.turns.every((turn) => turn.scripted)).toBe(true);
    expect(current.rehearsal.turns[0].feedback.verdict).toBe("natural");
    expect(current.rehearsal.turns[1].feedback.verdict).toBe("compare");

    await act(lesson.id, { action: "step", step: "rehearse", correct: 0, total: 0 });
    const finished = await act(lesson.id, { action: "finish" });
    expect(finished.lesson.completedAt).toBeTruthy();
    expect(finished.lesson.savedCards).toBe(lesson.content.phrases.length);
    await act(lesson.id, { action: "finish" });
    expect(await getAllCards(learner)).toHaveLength(lesson.content.phrases.length);

    const sessions = await listSessionsByUser(learner);
    expect(sessions).toHaveLength(1);
    expect(sessions[0].endedAt).toBeTruthy();
    expect((await computeProgressSummary(learner)).streakDays).toBe(1);
  });

  it("does not finish a lesson nobody practised", async () => {
    const { lesson } = await create({ topicId: "milk-tea" });
    await act(lesson.id, { action: "step", step: "brief", correct: 0, total: 0 });
    expect((await act(lesson.id, { action: "finish" })).lesson.completedAt).toBeUndefined();
    expect((await computeProgressSummary(learner)).streakDays).toBe(0);
    expect(await getAllCards(learner)).toHaveLength(0);
  });

  it("counts a lesson resumed the next day in a new session, without yesterday's minutes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime("2026-12-20T10:00:00Z");
    const { lesson } = await create({ topicId: "taxi" });
    await act(lesson.id, { action: "step", step: "brief", correct: 0, total: 0 });
    vi.setSystemTime("2026-12-20T10:20:00Z");
    await act(lesson.id, { action: "step", step: "listen", correct: 3, total: 3 });
    vi.setSystemTime("2026-12-21T10:00:00Z");
    await act(lesson.id, { action: "step", step: "speak", correct: 3, total: 3 });
    vi.setSystemTime("2026-12-21T10:02:00Z");
    await act(lesson.id, { action: "step", step: "read", correct: 1, total: 1 });
    await act(lesson.id, { action: "finish" });

    const sessions = await listSessionsByUser(learner);
    expect(sessions).toHaveLength(2);
    const latest = sessions.find((session) => session.startedAt.startsWith("2026-12-21"))!;
    expect(latest.durationSec).toBe(3 * 60);
  });

  it("hides one learner's lesson from another", async () => {
    const { lesson } = await create({ topicId: "milk-tea" });
    expect((await lessonGet(request(`/api/lessons/${lesson.id}`, "GET", undefined, other), params(lesson.id))).status).toBe(404);
    expect((await act(lesson.id, { action: "restart" }, other)).status).toBe(404);
    expect((await lessonDelete(request(`/api/lessons/${lesson.id}`, "DELETE", undefined, other), params(lesson.id))).status).toBe(404);
    expect((await lessonGet(request(`/api/lessons/${lesson.id}`), params(lesson.id))).status).toBe(200);
  });

  it("resumes an open situation instead of starting another", async () => {
    const first = await create({ topicId: "hotel" });
    const again = await create({ topicId: "hotel" });
    expect(again.lesson.id).toBe(first.lesson.id);
  });
});

describe("before and after the real situation", () => {
  it("counts down, reaches the planner, and remembers how it went once", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime("2026-12-20T10:00:00Z");
    const { lesson } = await create({ topicId: "meet-parents", eventDate: "2026-12-22" });
    const bodies = mockModel(plannerPayload);
    await ensureLearningPlan(learner, { force: true });
    expect(bodies[0].input.at(-1)!.content).toContain(`${lesson.content.title} on 2026-12-22`);

    const summary = async () => (await (await overviewGet(request("/api/lessons"))).json()).situations[0];
    expect(await summary()).toMatchObject({ daysUntil: 2, reflected: false });
    vi.setSystemTime("2026-12-23T10:00:00Z");
    expect((await summary()).daysUntil).toBe(-1);

    await act(lesson.id, { action: "reflect", outcome: "hard", note: "They spoke very fast" });
    await act(lesson.id, { action: "reflect", outcome: "mixed", note: "Better than I thought" });
    expect((await summary()).reflected).toBe(true);
    const memories = await listMemories(learner);
    expect(memories).toHaveLength(1);
    expect(memories[0].value).toBe("It went partly well. Better than I thought");
  });

  it("reminds the learner about a situation that is close", () => {
    const base = { profile: { minutesPerDay: 10 }, planItem: null, dueCards: 0, streakDays: 0 } as unknown as Parameters<typeof buildReminderMessage>[0];
    const message = buildReminderMessage({ ...base, upcoming: { lessonId: "abc", title: "Meet your partner’s parents", daysUntil: 1 } });
    expect(message.title).toBe("Meet your partner’s parents: tomorrow");
    expect(message.url).toBe("/lesson/abc");
  });
});

describe("live rehearsal", () => {
  const reply = {
    partner: "大杯还是中杯？", partnerEnglish: "Large or medium?", verdict: "understood",
    better: "来一杯珍珠奶茶。", betterEnglish: "A bubble tea, please.", note: "来 is how people order.", goalsMet: [1], finished: false
  };

  it("coaches each reply and answers a repeated request from what is saved", async () => {
    const { lesson } = await create({ topicId: "milk-tea" });
    const bodies = mockModel(reply);
    const first = await act(lesson.id, { action: "rehearse", turn: 0, message: "我想要奶茶" });
    expect(first.lesson.rehearsal).toMatchObject({ goalsMet: [0], finished: false });
    expect(first.lesson.rehearsal.turns[0]).toMatchObject({ scripted: false, feedback: { verdict: "understood", better: { hanzi: "来一杯珍珠奶茶。" } } });
    await act(lesson.id, { action: "rehearse", turn: 0, message: "我想要奶茶" });
    expect(bodies).toHaveLength(1);
  });

  const cards = async (query = "") => (await (await srsNext(request(`/api/srs/next?limit=20${query}`))).json()) as { items: ReviewItem[]; due: number; mistakes: number };

  it("remembers a mistake, practises it, and works it into the next rehearsal", async () => {
    const { lesson } = await create({ topicId: "milk-tea" });
    mockModel(reply);
    await act(lesson.id, { action: "rehearse", turn: 0, message: "我想要奶茶一个" });
    const { items } = await cards("&only=mistakes");
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: "say", line: { hanzi: "来一杯珍珠奶茶。" }, mistake: { said: "我想要奶茶一个", note: "来 is how people order." } });

    const bodies = mockModel(reply);
    await act(lesson.id, { action: "rehearse", turn: 1, message: "大杯" });
    expect(bodies[0].input[0].content).toContain("我想要奶茶一个 → 来一杯珍珠奶茶。");
    expect((await cards("&only=mistakes")).items).toHaveLength(1);
  });

  it("brings a learned phrase back sooner when it is missed in use", async () => {
    const [card] = await addSrsCards(learner, ["来一杯珍珠奶茶 (lái yì bēi zhēn zhū nǎi chá) - A bubble tea, please"]);
    for (let round = 0; round < 3; round++) await gradeCard(learner, card.id, "good");
    const { lesson } = await create({ topicId: "milk-tea" });
    mockModel(reply);
    await act(lesson.id, { action: "rehearse", turn: 0, message: "我想要奶茶一个" });
    const all = await getAllCards(learner);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ interval: 1, lastResult: "again" });
  });

  it.each([
    ["the reply was natural and only had another wording", { verdict: "natural" }],
    ["there is no better version", { better: null }],
    ["only punctuation differs", { better: "我想要奶茶！" }]
  ])("saves nothing when %s", async (_name, change) => {
    const { lesson } = await create({ topicId: "milk-tea" });
    mockModel({ ...reply, ...change });
    await act(lesson.id, { action: "rehearse", turn: 0, message: "我想要奶茶" });
    expect((await cards()).mistakes).toBe(0);
  });

  it("keeps going from the script when the model fails", async () => {
    const { lesson } = await create({ topicId: "milk-tea" });
    mockModel(new Error("down"));
    const { status, lesson: updated } = await act(lesson.id, { action: "rehearse", turn: 0, message: "你好" });
    expect(status).toBe(200);
    expect(updated.rehearsal.turns[0].scripted).toBe(true);
  });
});

describe("today's lesson", () => {
  const start = async () => (await (await todayPost(request("/api/lessons/today", "POST"))).json()).lesson as Lesson;

  it("is one lesson a day, even for a double tap", async () => {
    const [first, second] = await Promise.all([start(), start()]);
    expect(second.id).toBe(first.id);
    expect((await start()).id).toBe(first.id);
  });

  it("falls back to the library and moves through it day by day", async () => {
    mockModel(new Error("down"));
    vi.useFakeTimers({ toFake: ["Date"] });
    const topics: Array<string | undefined> = [];
    for (let day = 1; day <= LIBRARY_TOPICS.length; day++) {
      vi.setSystemTime(`2026-12-${String(day).padStart(2, "0")}T10:00:00Z`);
      topics.push((await start()).topicId);
    }
    expect(new Set(topics).size).toBe(LIBRARY_TOPICS.length);
  });
});
