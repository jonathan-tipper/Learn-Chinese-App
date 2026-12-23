/**
 * Client-safe lesson types and checks. One lesson rehearses one real situation through every
 * skill. The daily lesson and "Prepare" situations share this shape and the same player.
 */

export interface Line {
  hanzi: string;
  /** One entry per character of `hanzi`; empty for punctuation, digits and Latin letters. */
  pinyin: string[];
  english: string;
}

export interface Phrase extends Line {
  /** When to use it, or what a textbook would say instead. */
  note: string;
}

export interface Exchange {
  /** What the other person really says. */
  heard: Line;
  /** What the learner should get across, in English. */
  cue: string;
  reply: Line;
}

export interface ReadingTask {
  title: string;
  lines: Line[];
  question: string;
  options: string[];
  answer: number;
  explain: string;
}

export interface WritingTask {
  prompt: string;
  sample: Line;
  /** Single characters to write by hand. */
  characters: string[];
}

export interface LessonContent {
  title: string;
  scene: string;
  /** The other person, e.g. "Taxi driver". */
  partner: string;
  goals: string[];
  tips: string[];
  phrases: Phrase[];
  exchanges: Exchange[];
  reading: ReadingTask;
  writing: WritingTask;
}

export const LESSON_STEPS = ["brief", "listen", "speak", "read", "write", "rehearse"] as const;
export type LessonStep = typeof LESSON_STEPS[number];

export const STEP_LABELS: Record<LessonStep, string> = {
  brief: "Get ready",
  listen: "Listen",
  speak: "Speak",
  read: "Read",
  write: "Write",
  rehearse: "Rehearse"
};

export interface StepResult {
  correct: number;
  total: number;
  at: string;
}

export interface Feedback {
  /** "compare" means nothing assessed the answer: the learner compares it with `better`. */
  verdict: "natural" | "understood" | "unclear" | "compare";
  /** A more natural way to say what the learner meant, when there is one. */
  better?: Line;
  note: string;
}

export interface RehearsalTurn {
  said: string;
  feedback: Feedback;
  partner: Line;
  /** True when the prepared script answered because live coaching was unavailable. */
  scripted: boolean;
}

export interface Rehearsal {
  turns: RehearsalTurn[];
  goalsMet: number[];
  finished: boolean;
}

export type ReflectionOutcome = "well" | "mixed" | "hard";

export interface Lesson {
  id: string;
  userId: string;
  kind: "daily" | "situation";
  /** Set for lessons from the ready-made library. */
  topicId?: string;
  /** The learner's own description of the situation. */
  request?: string;
  /** Local date of a daily lesson. */
  lessonDate?: string;
  /** When the real situation happens (YYYY-MM-DD). */
  eventDate?: string;
  source: "library" | "generated";
  content: LessonContent;
  steps: Partial<Record<LessonStep, StepResult>>;
  rehearsal: Rehearsal;
  writing?: { text: string; feedback: Feedback };
  sessionId?: string;
  memoryId?: string;
  completedAt?: string;
  savedCards?: number;
  reflection?: { outcome: ReflectionOutcome; note: string; at: string };
  createdAt: string;
  updatedAt: string;
  /** Increases on every write, so two tabs cannot overwrite each other. */
  revision: number;
}

export interface LessonSummary {
  id: string;
  kind: Lesson["kind"];
  title: string;
  topicId?: string;
  eventDate?: string;
  daysUntil?: number;
  stepsDone: number;
  completed: boolean;
  reflected: boolean;
  updatedAt: string;
}

export interface LibraryTopic {
  id: string;
  title: string;
  category: string;
  blurb: string;
}

export const MAX_REHEARSAL_TURNS = 12;

export function nextStep(lesson: Pick<Lesson, "steps">): LessonStep | null {
  return LESSON_STEPS.find((step) => !lesson.steps[step]) ?? null;
}

const HAN_RE = /\p{Script=Han}/u;

export function hanOnly(text: string) {
  return Array.from(text.normalize("NFKC")).filter((char) => HAN_RE.test(char)).join("");
}

const TONE_MARKS: Record<string, string> = { "\u0304": "1", "\u0301": "2", "\u030c": "3", "\u0300": "4" };

/** "hǎo" → { base: "hao", tone: "3" }. ü, v and u: are all read as ü. */
function parseSyllable(syllable: string) {
  let base = "";
  let tone = "";
  for (const char of syllable.toLowerCase().normalize("NFD")) {
    if (TONE_MARKS[char]) tone = TONE_MARKS[char];
    else if (/[1-5]/.test(char)) tone = char === "5" ? "" : char;
    else if (char === "\u0308") base = base.replace(/u$/, "v");
    else if (/[a-z]/.test(char)) base += char;
  }
  return { base, tone };
}

export type TypedVerdict = "exact" | "pinyin" | "tones" | "different";

/**
 * Compare typed text with a line. Accepts characters, or pinyin with tone marks, tone numbers
 * or no tones. "tones" means the syllables are right but a tone that was typed is wrong.
 */
export function checkTyped(line: Pick<Line, "hanzi" | "pinyin">, typed: string): TypedVerdict {
  const typedHan = hanOnly(typed);
  if (typedHan) return typedHan === hanOnly(line.hanzi) ? "exact" : "different";

  const target = line.pinyin.filter(Boolean).map(parseSyllable);
  const text = typed.toLowerCase().replace(/u:/g, "v");
  if (parseSyllable(text).base !== target.map((item) => item.base).join("")) return "different";

  // Walk the typed text syllable by syllable, so a typed tone lands on the right syllable.
  const letters = Array.from(text.normalize("NFD"));
  let position = 0;
  for (const item of target) {
    let base = "";
    let tone = "";
    while (position < letters.length) {
      const char = letters[position];
      const isLetter = /[a-z]/.test(char);
      if (isLetter && base.length >= item.base.length) break;
      if (isLetter) base += char;
      else if (TONE_MARKS[char]) tone = TONE_MARKS[char];
      else if (/[1-4]/.test(char)) tone = char;
      position++;
    }
    if (tone && item.tone && tone !== item.tone) return "tones";
  }
  return "pinyin";
}

/** Three meanings to choose from: the right one and two others from the same situation. */
export function listeningOptions(exchanges: Exchange[], index: number): string[] {
  const right = exchanges[index].heard.english;
  const others = exchanges
    .map((_, offset) => exchanges[(index + offset + 1) % exchanges.length].heard.english)
    .filter((english) => english !== right)
    .slice(0, 2);
  // A fixed rotation per question: stable across re-renders, and not always first.
  const options = [right, ...others];
  const shift = (index * 2 + 1) % options.length;
  return [...options.slice(shift), ...options.slice(0, shift)];
}

export function pinyinText(line: Pick<Line, "hanzi" | "pinyin">) {
  return Array.from(line.hanzi)
    .map((char, index) => {
      const reading = line.pinyin[index];
      if (!reading) return char;
      return reading === "r" ? "r" : ` ${reading} `;
    })
    .join("")
    .replace(/ r(?!\p{L})/gu, "r ")
    .replace(/，/g, ",").replace(/。/g, ".").replace(/？/g, "?").replace(/！/g, "!").replace(/、/g, ",")
    .replace(/：/g, ":").replace(/…+/g, "…")
    .replace(/\s+/g, " ")
    .replace(/ ([,.?!:…])/g, "$1")
    .trim();
}

/** Whole days from one YYYY-MM-DD date to another. */
export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** Situations with a date still to come, soonest first. */
export function upcomingSituations(lessons: Lesson[], today: string) {
  return lessons
    .filter((lesson) => lesson.kind === "situation" && lesson.eventDate && lesson.eventDate >= today)
    .sort((a, b) => a.eventDate!.localeCompare(b.eventDate!));
}
