"use client";

import { type ReactNode, useState } from "react";
import { Eye } from "lucide-react";
import { AnswerBox } from "@/components/lesson/answer-box";
import { AudioProblem, LineRow } from "@/components/lesson/line-text";
import { SpokenFeedback } from "@/components/spoken-feedback";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { authedFetch } from "@/lib/authed-fetch";
import { type Line, checkTyped } from "@/lib/lesson";
import type { PronunciationScore } from "@/lib/pronunciation";
import type { Speaker } from "@/lib/use-speaker";
import type { Take } from "@/lib/use-voice-input";

const PASS_SCORE = 80;

interface Result {
  outcome: SayOutcome;
  message: string;
  score?: PronunciationScore;
  take?: Take;
}

/** "close" means the right words with a tone or sound off. */
export type SayOutcome = "right" | "close" | "wrong";

/**
 * Say one line in Chinese, from memory or by reading it, by voice or keyboard. Mount with a new
 * `key` for each line.
 */
export function SayLine({ line, note, pinyin, speaker, shown = false, before, getSessionId, onResult, onReveal, children }: {
  line: Line;
  note?: string;
  pinyin: boolean;
  speaker: Speaker;
  /** Show the Chinese from the start, for reading aloud. */
  shown?: boolean;
  /** Extra help under the question. */
  before?: ReactNode;
  /** Lets the coach learn from repeated sound and tone slips. */
  getSessionId?: () => Promise<string | null>;
  /** `fromMemory` is false once the answer has been shown. */
  onResult?: (outcome: SayOutcome, fromMemory: boolean) => void;
  onReveal?: () => void;
  /** What comes next, such as a Next button. */
  children?: (state: { answered: boolean; checking: boolean }) => ReactNode;
}) {
  const [revealed, setRevealed] = useState(shown);
  const [result, setResult] = useState<Result | null>(null);
  const [checking, setChecking] = useState(false);
  const visible = revealed || result !== null;

  function record(next: Result) {
    setResult(next);
    onResult?.(next.outcome, !visible);
  }

  async function answer(text: string, take?: Take) {
    const typed = checkTyped(line, text);
    if (!take) {
      record({
        outcome: typed === "tones" ? "close" : typed === "different" ? "wrong" : "right",
        message: {
          exact: "Just like that.",
          pinyin: "Try it in characters next time.",
          tones: `Right sounds, but check the tones. You wrote: ${text}`,
          different: `Yours may still work, so compare them. You wrote: ${text}`
        }[typed]
      });
      return true;
    }
    setChecking(true);
    try {
      const sessionId = await getSessionId?.().catch(() => null);
      const response = await authedFetch("/api/speech/score", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target: line.hanzi, transcript: text, ...(sessionId ? { sessionId } : {}) })
      });
      if (!response.ok) throw new Error("Scoring unavailable");
      const score = await response.json() as PronunciationScore;
      const outcome = score.score >= PASS_SCORE ? "right" : score.results.some((item) => item.status === "sound" || item.status === "missing") ? "wrong" : "close";
      record({ outcome, message: `Heard: ${text}`, score, take });
    } catch {
      record({ outcome: typed === "exact" ? "right" : "wrong", message: `Heard: ${text}`, take });
    } finally {
      setChecking(false);
    }
    return true;
  }

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">{shown ? "Read this aloud:" : "Say this in Chinese:"}</p>
        {!shown && <h2 className="text-xl font-semibold">{line.english}</h2>}
        {before}
      </div>
      {visible
        ? <Card><CardContent className="p-4"><LineRow line={line} note={note} pinyin={pinyin} speaker={speaker} /></CardContent></Card>
        : <Button variant="outline" size="sm" onClick={() => { setRevealed(true); onReveal?.(); }}><Eye />Show me</Button>}
      <AudioProblem speaker={speaker} />
      <AnswerBox label={`Your answer: ${line.english}`} placeholder="Speak or type Chinese" submitLabel="Check" busy={checking} onListen={speaker.stop} onAnswer={answer} />
      <p className="text-xs text-muted-foreground">Your recording is sent to OpenAI, or to your browser’s own speech service as a backup, to be turned into text. This app does not store it.</p>
      {result && (
        <div role="status" className="space-y-3">
          <p className="text-sm"><span className="font-semibold">{result.outcome === "right" ? result.take ? "Understood." : "Right." : result.outcome === "close" ? "Close." : "Not quite."}</span> {result.message}</p>
          {result.take && <SpokenFeedback target={line.hanzi} score={result.score} take={result.take} />}
        </div>
      )}
      {children?.({ answered: result !== null, checking })}
    </div>
  );
}
