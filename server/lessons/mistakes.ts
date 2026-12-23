import { type Line, hanOnly, pinyinText } from "@/lib/lesson";
import { type Mistake, MISTAKE_TAG, mistakeHints, readMistake } from "@/lib/review";
import { addSrsCards, getAllCards, gradeCard } from "@/server/store";

/**
 * What the learner got wrong, kept as review cards. Review brings each one back until it sticks,
 * and lessons, rehearsals and Chat work the current ones in. No separate list to go stale.
 */

const MAX_SAID = 80;
/** Once a correction has this many days between reviews, the coach stops bringing it up. */
const LEARNED_AFTER_DAYS = 14;

/** Saves a correction. Never fails the turn it came from. */
export async function recordMistake(userId: string, mistake: Mistake & { better: Line; topic?: string }): Promise<number> {
  const { better } = mistake;
  const said = mistake.said.replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, MAX_SAID);
  if (!said || !better.english || !hanOnly(better.hanzi) || hanOnly(said) === hanOnly(better.hanzi)) return 0;
  try {
    const known = (await getAllCards(userId)).find((card) => hanOnly(card.prompt) === hanOnly(better.hanzi));
    if (known) {
      // They had this one and missed it in use, so it comes back sooner.
      if (known.interval > 1) await gradeCard(userId, known.id, "again");
      return 0;
    }
    const saved = await addSrsCards(userId, [`${better.hanzi} (${pinyinText(better)}) - ${better.english}`], {
      tags: [MISTAKE_TAG, ...(mistake.topic ? [mistake.topic] : [])],
      hints: mistakeHints({ said, note: mistake.note })
    });
    return saved.length;
  } catch (error) {
    console.warn("Could not save a correction:", error instanceof Error ? error.name : "unknown error");
    return 0;
  }
}

/** Corrections still being learned, the ones due soonest first. */
export async function openMistakes(userId: string) {
  return (await getAllCards(userId))
    .filter((card) => card.interval < LEARNED_AFTER_DAYS && readMistake(card))
    .sort((a, b) => a.nextDueAt.localeCompare(b.nextDueAt));
}

/** Short enough for a prompt: “said” → “better”. */
export async function mistakesForPrompt(userId: string, limit = 4): Promise<string[]> {
  const cards = await openMistakes(userId).catch(() => []);
  return cards.slice(0, limit).map((card) => `${readMistake(card)!.said} → ${card.prompt}`);
}
