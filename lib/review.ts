import type { Line } from "@/lib/lesson";

/** Client-safe review types. A card is practised a different way each time it comes round. */

export type ReviewKind = "listen" | "say" | "read" | "write";

export interface ReviewItem {
  id: string;
  kind: ReviewKind;
  line: Line;
  /** The card's own reading, when it does not line up with the characters. */
  reading?: string;
  hint?: string;
  /** Not due yet, so this is extra practice and the schedule stays as it is. */
  early?: boolean;
  /** Three meanings to choose from, for listening. */
  options?: string[];
  /** Set when the card came from something the learner got wrong. */
  mistake?: Mistake;
}

export interface Mistake {
  said: string;
  note: string;
}

export const MISTAKE_TAG = "mistake";
const SAID = "You said: ";

export const mistakeHints = ({ said, note }: Mistake) => [`${SAID}${said}`, note];

export function readMistake(card: { tags: string[]; hints: string[] }): Mistake | undefined {
  if (!card.tags.includes(MISTAKE_TAG) || !card.hints[0]?.startsWith(SAID)) return undefined;
  return { said: card.hints[0].slice(SAID.length), note: card.hints[1] ?? "" };
}
