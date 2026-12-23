"use client";

import { type ReactNode, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, Eye, Headphones, Loader2, Mic, PenLine, Turtle, Volume2 } from "lucide-react";
import { CharacterWriter, WRITTEN_WELL } from "@/components/lesson/character-writer";
import { AudioProblem, Hanzi, LineRow } from "@/components/lesson/line-text";
import { Options } from "@/components/lesson/options";
import { SayLine } from "@/components/say-line";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { isTyping } from "@/lib/keyboard";
import { hanOnly } from "@/lib/lesson";
import type { ReviewItem, ReviewKind } from "@/lib/review";
import type { SrsGrade } from "@/lib/types";
import type { Speaker } from "@/lib/use-speaker";
import { cn } from "@/lib/utils";

const KINDS: Record<ReviewKind, { label: string; Icon: typeof Mic }> = {
  listen: { label: "Listen", Icon: Headphones },
  say: { label: "Say it", Icon: Mic },
  read: { label: "Read", Icon: BookOpen },
  write: { label: "Write by hand", Icon: PenLine }
};

const GRADES: Array<{ grade: SrsGrade; label: string; style: string }> = [
  { grade: "again", label: "Again", style: "border-destructive/60 bg-destructive/10" },
  { grade: "hard", label: "Hard", style: "border-amber-500/60 bg-amber-500/10" },
  { grade: "good", label: "Good", style: "border-jade/60 bg-jade/10" },
  { grade: "easy", label: "Easy", style: "border-jade/60 bg-jade/10" }
];

/** The learner has the last word: the suggested grade is one key away, and so are the others. */
function GradeButtons({ suggested, onGrade }: { suggested: SrsGrade; onGrade: (grade: SrsGrade) => void }) {
  useEffect(() => {
    function press(event: KeyboardEvent) {
      // Tone numbers such as "ni3" must never grade the card behind the input.
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || isTyping(event)) return;
      const chosen = GRADES[Number(event.key) - 1];
      if (!chosen) return;
      event.preventDefault();
      onGrade(chosen.grade);
    }
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [onGrade]);

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold">How well did you know it?</legend>
      <div className="grid grid-cols-4 gap-2">
        {GRADES.map(({ grade, label, style }, index) => (
          <button
            key={grade}
            type="button"
            aria-keyshortcuts={String(index + 1)}
            onClick={() => onGrade(grade)}
            className={cn(
              "min-h-12 rounded-lg border text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              grade === suggested && ["font-semibold", style]
            )}
          >
            {label}
            {grade === suggested && <span className="sr-only"> (suggested)</span>}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** One review card, practised by ear, by voice, by eye or by hand. Mount with a new `key` per card. */
export function ReviewCard({ item, speaker, getSessionId, onGrade }: {
  item: ReviewItem;
  speaker: Speaker;
  getSessionId: () => Promise<string | null>;
  onGrade: (grade: SrsGrade) => void;
}) {
  const { line, mistake } = item;
  const [suggested, setSuggested] = useState<SrsGrade | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const [showText, setShowText] = useState(false);
  const [writing, setWriting] = useState({ index: 0, missed: 0, skipped: false });
  const { label, Icon } = KINDS[item.kind];
  const characters = Array.from(line.hanzi);
  const writable = characters.flatMap((char, index) => hanOnly(char) ? [{ char, reading: line.pinyin[index] }] : []);
  const grade = useCallback((value: SrsGrade) => onGrade(value), [onGrade]);

  const answer = (
    <Card>
      <CardContent className="space-y-2 p-4">
        <LineRow line={line} pinyin note={item.reading} speaker={speaker} />
        {mistake?.note && <p className="text-sm text-muted-foreground">{mistake.note}</p>}
        <Link href={`/characters?entry=${encodeURIComponent(hanOnly(line.hanzi).slice(0, 4))}`} className="inline-block text-sm underline underline-offset-2">About these characters</Link>
      </CardContent>
    </Card>
  );

  let body: ReactNode;
  if (item.kind === "say") {
    body = (
      <SayLine
        line={line}
        note={mistake?.note}
        pinyin
        speaker={speaker}
        getSessionId={getSessionId}
        before={mistake
          ? <p className="text-sm text-muted-foreground">Last time you said: <span lang="zh-CN" className="hanzi-text text-foreground">{mistake.said}</span></p>
          : item.hint && <p className="text-sm text-muted-foreground">{item.hint}</p>}
        onReveal={() => setSuggested("again")}
        onResult={(outcome, fromMemory) => setSuggested((before) => {
          // A second try after seeing the answer is practice, not recall.
          if (!fromMemory) return before ?? "again";
          return outcome === "right" ? "good" : outcome === "close" ? "hard" : "again";
        })}
      />
    );
  } else if (item.kind === "listen" && item.options) {
    const right = item.options.indexOf(line.english);
    body = (
      <div className="space-y-4">
        <div className="flex justify-center gap-2">
          <Button size="lg" onClick={() => void speaker.play(line.hanzi)}>{speaker.playing === line.hanzi ? <Loader2 className="animate-spin" /> : <Volume2 />}Play</Button>
          <Button size="lg" variant="outline" onClick={() => void speaker.play(line.hanzi, { slow: true })}><Turtle />Slowly</Button>
        </div>
        {showText && chosen === null && <p className="text-center text-2xl font-semibold"><Hanzi line={line} pinyin={false} /></p>}
        <div className="flex flex-col items-center gap-2">
          <AudioProblem speaker={speaker} />
          {!showText && chosen === null && <Button variant="ghost" size="sm" onClick={() => setShowText(true)}><Eye />Show the words</Button>}
        </div>
        <h2 className="font-semibold">What does it mean?</h2>
        <Options options={item.options} answer={right} chosen={chosen} onChoose={(index) => {
          setChosen(index);
          setSuggested(index !== right ? "again" : showText ? "hard" : "good");
        }} />
        {chosen !== null && answer}
      </div>
    );
  } else if (item.kind === "write" && !suggested) {
    const next = writable[writing.index];
    body = (
      <div className="space-y-4">
        <p className="text-center text-sm text-muted-foreground">{line.english}</p>
        <CharacterWriter
          key={writing.index}
          character={next.char}
          reading={next.reading}
          onDone={(mistakes) => {
            const state = { index: writing.index + 1, missed: writing.missed + (mistakes ?? 0), skipped: writing.skipped || mistakes === null };
            setWriting(state);
            if (state.index === writable.length) setSuggested(state.skipped ? "hard" : state.missed <= WRITTEN_WELL * writable.length ? "good" : "again");
          }}
        />
      </div>
    );
  } else if (item.kind === "write") {
    body = answer;
  } else {
    body = suggested ? answer : (
      <div className="space-y-4 text-center">
        <p className="text-3xl font-semibold"><Hanzi line={line} pinyin={false} /></p>
        <p className="text-sm text-muted-foreground">Say what it means and how it sounds, then check.</p>
        <Button onClick={() => { setSuggested("good"); void speaker.play(line.hanzi); }}><Eye />Check</Button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <p className="flex items-center gap-2 text-sm font-medium"><Icon className="h-4 w-4 text-muted-foreground" />{label}</p>
      {body}
      {suggested && <GradeButtons suggested={suggested} onGrade={grade} />}
    </div>
  );
}
