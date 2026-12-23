import { InferenceError } from "@/lib/inference-error";
import { recordTextUsage } from "@/server/llm/usage";
import { z } from "zod";
import { env } from "@/lib/env";
import type { CharacterCard } from "@/lib/types";
import { getCachedCharacterCard, saveCharacterCard } from "@/server/store";
import { chatComplete, zodTextFormat, parseJsonObject } from "@/server/llm/openai";

/**
 * Character card agent: turns a studied hanzi entry into a structured learning card
 * (radicals, components, mnemonic, common words, example). Cards are cached globally
 * because the content is not learner-specific, so a card is shared only after every part
 * of it has been checked against the canonical entry.
 */

const CJK_ENTRY_RE = /^[一-鿿㐀-䶿]{1,4}$/;

/**
 * Bump when the checks below change. Cached cards from an older policy are revalidated on
 * read and treated as unavailable (and rebuilt) if they fail.
 */
export const CARD_VALIDATION_VERSION = 2;

/** Required text. Payloads are trimmed before validation, so whitespace-only values are missing. */
const text = (max: number) => z.string().min(1).max(max);

const breakdownSchema = z.object({
  hanzi: text(2),
  pinyin: text(20),
  meaning: text(120),
  radical: text(12),
  radicalMeaning: text(80),
  components: text(300),
  mnemonic: text(320),
  strokeCount: z.number().int().min(1).max(64).optional().nullable()
});

const wordSchema = z.object({
  hanzi: text(12),
  pinyin: text(60),
  english: text(120)
});

const cardSchema = z.object({
  pinyin: text(60),
  meaning: text(160),
  characters: z.array(breakdownSchema).min(1).max(4),
  commonWords: z.array(wordSchema).max(6).default([]),
  exampleSentence: z.object({
    hanzi: text(60),
    pinyin: text(200),
    english: text(200)
  }),
  usageTip: z.string().max(300).default("")
});

export class CardValidationError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "CardValidationError";
  }
}

const cardFormat = zodTextFormat(cardSchema.extend({
  characters: z.array(breakdownSchema.extend({ strokeCount: z.number().int().min(1).max(64).nullable() })).min(1).max(4),
  commonWords: cardSchema.shape.commonWords.removeDefault(),
  usageTip: cardSchema.shape.usageTip.removeDefault()
}), "character_card");

export function isValidCharacterEntry(entry: string) {
  return CJK_ENTRY_RE.test(entry.trim());
}

type Loose = Record<string, unknown>;

function asRecord(value: unknown): Loose {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Loose) : {};
}

function pick(record: Loose, keys: string[]) {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value;
    if (typeof value === "number") return value;
  }
  return undefined;
}

function pickNumber(record: Loose, keys: string[]) {
  const value = pick(record, keys);
  if (typeof value === "number") return value;
  if (typeof value === "string" && /^\d+$/.test(value.trim())) return Number(value.trim());
  return undefined;
}

/**
 * Models are inconsistent about key names ("english" vs "meaning", "word" vs "hanzi").
 * Map the common variants onto the schema before validating.
 */
export function coerceCharacterCardPayload(raw: unknown): unknown {
  const root = asRecord(raw);
  const characters = Array.isArray(root.characters) ? root.characters : Array.isArray(root.breakdown) ? root.breakdown : [];
  const words = Array.isArray(root.commonWords) ? root.commonWords : Array.isArray(root.words) ? root.words : Array.isArray(root.common_words) ? root.common_words : [];
  const sentence = asRecord(root.exampleSentence ?? root.example ?? root.example_sentence ?? root.sentence);

  return {
    pinyin: pick(root, ["pinyin", "pronunciation"]),
    meaning: pick(root, ["meaning", "english", "definition", "gloss", "translation"]),
    characters: characters.map((item) => {
      const record = asRecord(item);
      const radical = asRecord(record.radical);
      return {
        hanzi: pick(record, ["hanzi", "character", "char", "chinese"]),
        pinyin: pick(record, ["pinyin", "pronunciation"]),
        meaning: pick(record, ["meaning", "english", "definition", "gloss", "coreMeaning", "core_meaning", "translation"]),
        radical: typeof record.radical === "string" ? record.radical : pick(radical, ["hanzi", "radical", "character", "symbol"]),
        radicalMeaning: pick(record, ["radicalMeaning", "radical_meaning"]) ?? pick(radical, ["meaning", "english"]),
        components: pick(record, ["components", "composition", "structure", "breakdown"]),
        mnemonic: pick(record, ["mnemonic", "memoryAid", "memory_aid", "story"]),
        strokeCount: pickNumber(record, ["strokeCount", "stroke_count", "strokes"]) ?? null
      };
    }),
    commonWords: words.map((item) => {
      const record = asRecord(item);
      return {
        hanzi: pick(record, ["hanzi", "word", "chinese", "characters", "term"]),
        pinyin: pick(record, ["pinyin", "pronunciation"]),
        english: pick(record, ["english", "meaning", "definition", "gloss", "translation"])
      };
    }),
    exampleSentence: {
      hanzi: pick(sentence, ["hanzi", "chinese", "sentence", "text", "zh"]),
      pinyin: pick(sentence, ["pinyin", "pronunciation"]),
      english: pick(sentence, ["english", "meaning", "translation", "gloss", "en"])
    },
    usageTip: pick(root, ["usageTip", "usage_tip", "tip", "usage", "note"]) ?? ""
  };
}

function trimStrings(value: unknown): unknown {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return value.map(trimStrings);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, trimStrings(item)]));
  }
  return value;
}

/** Pure: validate and tidy model output into a CharacterCard. Throws CardValidationError. */
export function normalizeCharacterCard(raw: unknown, entry: string, meta: { generatedBy: string; generatedAt?: string }): CharacterCard {
  const result = cardSchema.safeParse(trimStrings(coerceCharacterCardPayload(raw)));
  if (!result.success) throw new CardValidationError("schema");
  const parsed = result.data;
  const chars = Array.from(entry);
  const glyphs = new Set(chars);

  // A breakdown for a character outside the entry means the model described something else.
  if (parsed.characters.some((item) => !glyphs.has(item.hanzi))) {
    throw new CardValidationError("unrelated_breakdown");
  }
  if (!parsed.exampleSentence.hanzi.includes(entry)) {
    throw new CardValidationError("example_mismatch");
  }

  // Matched by glyph, never by position, so repeated glyphs (妈妈) resolve to the same breakdown.
  const characters = chars.map((hanzi) => {
    const match = parsed.characters.find((item) => item.hanzi === hanzi);
    if (!match) throw new CardValidationError("missing_breakdown");
    return {
      hanzi,
      pinyin: match.pinyin.trim(),
      meaning: match.meaning.trim(),
      radical: match.radical.trim(),
      radicalMeaning: match.radicalMeaning.trim(),
      components: match.components.trim(),
      mnemonic: match.mnemonic.trim(),
      strokeCount: match.strokeCount ?? undefined
    };
  });

  const commonWords = parsed.commonWords
    .map((word) => ({ hanzi: word.hanzi.trim(), pinyin: word.pinyin.trim(), english: word.english.trim() }))
    .filter((word) => word.hanzi !== entry && word.hanzi.includes(entry))
    .slice(0, 5);

  return {
    entry,
    pinyin: parsed.pinyin.trim(),
    meaning: parsed.meaning.trim(),
    characters,
    commonWords,
    exampleSentence: {
      hanzi: parsed.exampleSentence.hanzi.trim(),
      pinyin: parsed.exampleSentence.pinyin.trim(),
      english: parsed.exampleSentence.english.trim()
    },
    usageTip: parsed.usageTip.trim(),
    generatedBy: meta.generatedBy,
    generatedAt: meta.generatedAt ?? new Date().toISOString(),
    validationVersion: CARD_VALIDATION_VERSION
  };
}

const filled = (value: unknown) => typeof value === "string" && value.trim().length > 0;

/** Pure: whether a stored card still meets the current policy for this entry. */
export function isStoredCardValid(card: CharacterCard | null | undefined, entry: string): boolean {
  if (!card || card.entry !== entry || !filled(card.pinyin) || !filled(card.meaning)) return false;
  const chars = Array.from(entry);
  if (!Array.isArray(card.characters) || card.characters.length !== chars.length) return false;
  const breakdownsMatch = card.characters.every((item, index) =>
    item?.hanzi === chars[index]
    && [item.pinyin, item.meaning, item.radical, item.radicalMeaning, item.components, item.mnemonic].every(filled)
  );
  if (!breakdownsMatch) return false;
  const example = card.exampleSentence;
  if (!example || !filled(example.pinyin) || !filled(example.english) || typeof example.hanzi !== "string" || !example.hanzi.includes(entry)) {
    return false;
  }
  return (card.commonWords ?? []).every((word) =>
    typeof word?.hanzi === "string" && word.hanzi.includes(entry) && filled(word.pinyin) && filled(word.english)
  );
}

/** Built only from the canonical entry: learner hints and glosses never shape shared content. */
function buildPrompt(entry: string) {
  return [
    `Create a learning card for the Mandarin entry: ${entry}.`,
    "Audience: an adult beginner-to-intermediate learner who wants to recognise and remember it.",
    "For EACH character in the entry give: hanzi, pinyin with tone marks, core meaning, its Kangxi radical and the radical's meaning, a short 'components' explanation of how the parts combine (<=30 words), a vivid mnemonic that links the components to the meaning (<=35 words, concrete imagery, no puns that only work in English spelling), and strokeCount if you are certain (otherwise null).",
    "Then give 3-5 commonWords that contain the whole entry (or, for a single character, common words built with it), each with pinyin and English, ordered by frequency.",
    "Give one exampleSentence using the entry: beginner-friendly, <=12 characters, with pinyin and English.",
    "Give a usageTip (<=30 words): register, a collocation, or a mistake learners make.",
    "Accuracy matters more than completeness. Never invent radicals or words. Use simplified characters.",
    "Return JSON only, using EXACTLY this shape and these key names:",
    JSON.stringify({
      pinyin: "…",
      meaning: "…",
      characters: [{ hanzi: "…", pinyin: "…", meaning: "…", radical: "…", radicalMeaning: "…", components: "…", mnemonic: "…", strokeCount: null }],
      commonWords: [{ hanzi: "…", pinyin: "…", english: "…" }],
      exampleSentence: { hanzi: "…", pinyin: "…", english: "…" },
      usageTip: "…"
    })
  ].join("\n");
}

const inFlight = new Map<string, Promise<CharacterCardResult>>();

export class CardRebuildForbiddenError extends Error {
  constructor() {
    super("Only maintainers can rebuild a shared character card.");
    this.name = "CardRebuildForbiddenError";
  }
}

export interface CharacterCardResult {
  card: CharacterCard;
  cached: boolean;
}

/** Maintainers may rebuild a shared card. Configured by user ID on the server only. */
export function isCharacterCardMaintainer(userId: string) {
  return (process.env.CHARACTER_CARD_MAINTAINER_IDS ?? "")
    .split(",")
    .map((id) => id.trim().toLowerCase())
    .filter(Boolean)
    .includes(userId.toLowerCase());
}

export async function getOrCreateCharacterCard(
  rawEntry: string,
  options: { userId: string; rebuild?: boolean; model?: string }
): Promise<CharacterCardResult> {
  const entry = rawEntry.trim();
  if (!isValidCharacterEntry(entry)) {
    throw new Error("Character cards are available for entries of 1 to 4 Chinese characters.");
  }
  if (options.rebuild && !isCharacterCardMaintainer(options.userId)) {
    throw new CardRebuildForbiddenError();
  }

  if (!options.rebuild) {
    const cached = await getCachedCharacterCard(entry);
    // Current-policy cards are served as stored; older ones must pass the current checks.
    if (cached && (cached.validationVersion === CARD_VALIDATION_VERSION || isStoredCardValid(cached, entry))) {
      return { card: cached, cached: true };
    }
    if (cached) console.warn(JSON.stringify({ event: "character_card_rejected", reason: "stale_cached_card", version: cached.validationVersion ?? 1 }));
  }

  const pending = inFlight.get(entry);
  if (pending) return pending;

  const task = (async () => {
    try {
      const result = await chatComplete({
        model: options.model ?? env.openaiComplexModel,
        format: cardFormat,
        temperature: 0.2,
        maxTokens: 1200,
        timeoutMs: 60_000,
        messages: [
          {
            role: "system",
            content: "You are a meticulous teacher of Chinese characters (汉字) with deep knowledge of radicals, etymology and modern usage. Always return valid JSON."
          },
          { role: "user", content: buildPrompt(entry) }
        ]
      });

      await recordTextUsage(options.userId, "CharacterCard", result);
      let card: CharacterCard;
      try {
        card = normalizeCharacterCard(parseJsonObject(result.content), entry, { generatedBy: result.model });
      } catch (error) {
        const reason = error instanceof CardValidationError ? error.message : "unparseable";
        console.warn(JSON.stringify({ event: "character_card_rejected", reason, version: CARD_VALIDATION_VERSION }));
        // Nothing is written: a previously shared valid card stays in place.
        throw new InferenceError("The coach returned an invalid character card. Please try again.", 502);
      }
      await saveCharacterCard(card);
      return {
        card,
        cached: false
      };
    } finally {
      inFlight.delete(entry);
    }
  })();

  inFlight.set(entry, task);
  return task;
}
