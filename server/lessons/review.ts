import { pinyin } from "pinyin-pro";
import { type Line, hanOnly } from "@/lib/lesson";
import { type ReviewItem, type ReviewKind, readMistake } from "@/lib/review";
import type { SrsCard } from "@/lib/types";
import { toLine } from "@/server/lessons/line";

/** Listening and speaking come up most, and writing by hand least, because it takes longest. */
const ROTATION: ReviewKind[] = ["listen", "say", "read", "say", "write"];
const MAX_HANDWRITTEN = 2;
/** Longer than any phrase worth a card. */
const MAX_READING = 80;

const bare = (text: string) => text.toLowerCase().replace(/ü|v|u:/g, "ü").normalize("NFD")
  .replace(/[\u0300\u0301\u0304\u030c]/g, "").normalize("NFC").replace(/[^a-zü]/g, "");

/**
 * Split a card's own reading over its characters. The dictionary alone would read 行 in 银行 or a
 * lone 长 its own way, while the card holds the reading that was taught. Null if they do not fit.
 */
export function splitReading(hanzi: string, reading: string): string[] | null {
  const letters = Array.from(reading.normalize("NFC")).filter((char) => /\p{L}/u.test(char));
  const characters = Array.from(hanzi);
  if (characters.length > MAX_READING) return null;
  /** Places already found to lead nowhere. Without this, repeated ambiguous syllables take exponential time. */
  const dead = new Set<string>();

  function from(index: number, position: number): string[] | null {
    if (index === characters.length) return position === letters.length ? [] : null;
    if (!hanOnly(characters[index])) {
      const rest = from(index + 1, position);
      return rest && ["", ...rest];
    }
    if (dead.has(`${index}:${position}`)) return null;
    const candidates = new Set(pinyin(characters[index], { multiple: true, type: "array", toneType: "none" }).map(bare));
    if (characters[index] === "儿") candidates.add("r");
    for (const candidate of candidates) {
      const taken = letters.slice(position, position + candidate.length).join("");
      if (!candidate || bare(taken) !== candidate) continue;
      const rest = from(index + 1, position + candidate.length);
      if (rest) return [taken.toLowerCase(), ...rest];
    }
    dead.add(`${index}:${position}`);
    return null;
  }
  return from(0, 0);
}

function cardLine(card: Pick<SrsCard, "prompt" | "answer">): { line: Line; reading?: string } {
  const cut = card.answer.indexOf(" — ");
  const reading = cut > 0 ? card.answer.slice(0, cut) : "";
  // Some early cards were saved without a meaning, with the prompt as its own answer.
  const english = cut > 0 ? card.answer.slice(cut + 3) : card.answer.trim() === card.prompt.trim() ? "" : card.answer;
  const line = toLine(card.prompt, english);
  if (!reading) return { line };
  const split = splitReading(line.hanzi, reading);
  return split ? { line: { ...line, pinyin: split } } : { line, reading };
}

function overlaps(a: string, b: string) {
  const [first, second] = [a, b].map((text) => text.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").trim());
  return first.includes(second) || second.includes(first);
}

/** The right meaning and two that could not also be right. Null when there are not enough. */
function meanings(english: string, pool: string[], position: number): string[] | null {
  const others: string[] = [];
  for (let offset = 0; offset < pool.length && others.length < 2; offset++) {
    const candidate = pool[(position * 7 + offset) % pool.length];
    if (![english, ...others].some((taken) => overlaps(taken, candidate))) others.push(candidate);
  }
  if (others.length < 2) return null;
  const options = [english, ...others];
  const shift = position % 3;
  return [...options.slice(shift), ...options.slice(0, shift)];
}

/** Pure: choose how to practise each card. `all` supplies wrong answers for listening. */
export function buildReview(cards: SrsCard[], all: SrsCard[], now = Date.now()): ReviewItem[] {
  const pool = Array.from(new Set(all.map((card) => cardLine(card).line.english).filter(Boolean)));
  return cards.map((card, position) => {
    const { line, reading } = cardLine(card);
    const mistake = readMistake(card);
    const characters = hanOnly(line.hanzi).length;
    const options = meanings(line.english, pool, position);
    let kind: ReviewKind = mistake ? "say" : ROTATION[position % ROTATION.length];
    if (kind === "write" && characters > MAX_HANDWRITTEN) kind = "listen";
    if (kind === "listen" && !options) kind = "read";
    // Without a meaning there is nothing to ask for in Chinese.
    if (!line.english || !characters) kind = "read";
    return {
      id: card.id,
      kind,
      line,
      ...(reading ? { reading } : {}),
      ...(Date.parse(card.nextDueAt) > now ? { early: true } : {}),
      ...(mistake ? { mistake } : card.hints[0] ? { hint: card.hints[0] } : {}),
      ...(kind === "listen" ? { options: options! } : {})
    };
  });
}
