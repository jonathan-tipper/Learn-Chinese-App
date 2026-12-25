import { vi } from "vitest";

export const tutorStructured = {
  answer: "To order tea politely say 请给我一杯茶 (qǐng gěi wǒ yì bēi chá) — please give me a cup of tea.",
  keyPoints: ["请 (qǐng) softens any request"],
  examples: ["请给我一杯茶。 (Qǐng gěi wǒ yì bēi chá.) — Please give me a cup of tea.", "我想喝茶。 (Wǒ xiǎng hē chá.) — I want to drink tea."],
  microExercise: "Order a coffee instead of tea using the same pattern.",
  suggestedReviewItems: ["茶 (chá) - tea", "请 (qǐng) - please"],
  grammarPoints: [],
  topic: "ordering drinks"
};

export const plannerPayload = {
  rationale: "You want to order food and talk to family, so the week alternates restaurant phrases with home routines.",
  items: Array.from({ length: 7 }, (_, index) => ({
    day: index + 1,
    title: index === 6 ? "Weekly review" : `Focus day ${index + 1}`,
    canDo: index === 0 ? "order a drink politely" : `I can do task ${index + 1}`,
    lessonFocus: `Lesson focus ${index + 1}.`,
    reviewFocus: "Due cards",
    modalities: ["speaking", "review"],
    reason: "Matches your restaurant goal.",
    estimatedMinutes: 10
  }))
};

export const curatorPayload = {
  memories: [
    { type: "topic", key: "Toddler at home", value: "Has a toddler and wants bedtime and bath phrases." }
  ]
};

export const characterCardPayload = {
  pinyin: "chá",
  meaning: "tea",
  characters: [{
    hanzi: "茶",
    pinyin: "chá",
    meaning: "tea",
    radical: "艹",
    radicalMeaning: "grass / plant",
    components: "Grass on top, a person in the middle, a tree below: a plant people pick from trees.",
    mnemonic: "A person standing between grass and a tree, plucking leaves for tea.",
    strokeCount: 9
  }],
  commonWords: [
    { hanzi: "茶", pinyin: "chá", english: "tea" },
    { hanzi: "绿茶", pinyin: "lǜchá", english: "green tea" },
    { hanzi: "茶杯", pinyin: "chábēi", english: "teacup" }
  ],
  exampleSentence: { hanzi: "我想喝茶。", pinyin: "Wǒ xiǎng hē chá.", english: "I want to drink tea." },
  usageTip: "喝茶 (drink tea) is the natural collocation; 吃茶 is dialectal."
};

type Options = {
  onCall?: (body: Record<string, unknown>) => void;
  tutor?: unknown;
  /** What the transcription model hears. */
  heard?: string;
  onTranscribe?: (form: FormData) => void;
};

export function mockResponse(content: string, model = "gpt-6-luna") {
  return {
    id: "resp_test",
    object: "response",
    status: "completed",
    model,
    output: [{
      type: "message", role: "assistant", status: "completed",
      content: [{ type: "output_text", text: content, annotations: [] }]
    }],
    usage: { input_tokens: 120, input_tokens_details: { cached_tokens: 0 }, output_tokens: 80, total_tokens: 200 }
  };
}

export function mockStream(events: unknown[]) {
  const bytes = new TextEncoder().encode(events.map((event) =>
    `event: ${(event as { type: string }).type}\ndata: ${JSON.stringify(event)}\n\n`
  ).join(""));
  return new Response(new ReadableStream({
    start(controller) {
      // Deliberately split SSE records and multibyte characters across reads.
      for (let i = 0; i < bytes.length; i += 97) controller.enqueue(bytes.slice(i, i + 97));
      controller.close();
    }
  }), { headers: { "Content-Type": "text/event-stream" } });
}

export function installOpenAIMock(options: Options = {}) {
  const calls: Array<Record<string, unknown>> = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    if (request.url === "https://api.openai.com/v1/audio/transcriptions") {
      options.onTranscribe?.(await request.formData());
      return Response.json({ text: options.heard ?? "来一杯茶" });
    }
    if (request.url !== "https://api.openai.com/v1/responses") {
      throw new Error(`Unexpected external fetch in test: ${request.url}`);
    }
    const body = await request.json();
    calls.push(body);
    options.onCall?.(body);
    const text = body.input.map((m: { content: string }) => m.content).join("\n");
    let content: string;
    if (text.includes("Design the next 7 days")) content = JSON.stringify(plannerPayload);
    else if (text.includes("long-term memory of a Mandarin coaching app")) content = JSON.stringify(curatorPayload);
    else if (text.includes("past-tense summaries")) content = "Practised ordering tea politely with 请 (qǐng) and 茶 (chá).";
    else if (text.includes("weekly progress recap")) content = "This week you practised ordering tea.";
    else if (text.includes("Create a learning card")) content = JSON.stringify(characterCardPayload);
    else content = JSON.stringify(options.tutor ?? tutorStructured);

    const response = mockResponse(content, body.model);
    if (!body.stream) return Response.json(response);
    const events: unknown[] = [];
    for (let i = 0; i < content.length; i += 7) {
      events.push({ type: "response.output_text.delta", delta: content.slice(i, i + 7) });
    }
    events.push({ type: "response.completed", response });
    return mockStream(events);
  });

  globalThis.fetch = fetchMock as unknown as typeof fetch;
  return { fetchMock, calls };
}

export function parseSseEvents(raw: string) {
  return raw
    .split("\n\n")
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk) => chunk.replace(/^data:\s*/, ""))
    .map((chunk) => JSON.parse(chunk) as Record<string, unknown> & { type: string });
}
