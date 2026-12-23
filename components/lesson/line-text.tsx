"use client";

import { Loader2, Turtle, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Line } from "@/lib/lesson";
import type { Speaker } from "@/lib/use-speaker";
import { cn } from "@/lib/utils";

/** Chinese with optional pinyin above each character. */
export function Hanzi({ line, pinyin, className }: { line: Pick<Line, "hanzi" | "pinyin">; pinyin: boolean; className?: string }) {
  return (
    <span lang="zh-CN" className={cn("hanzi-text", pinyin && "leading-[2.1]", className)}>
      {pinyin
        ? Array.from(line.hanzi).map((char, index) => line.pinyin[index]
          ? <ruby key={index}>{char}<rt>{line.pinyin[index]}</rt></ruby>
          : <span key={index}>{char}</span>)
        : line.hanzi}
    </span>
  );
}

export function PlayButtons({ text, label = text, speaker, slow = true }: {
  text: string;
  /** Names the line for screen readers when its words are hidden. */
  label?: string;
  speaker: Speaker;
  slow?: boolean;
}) {
  const busy = speaker.playing === text;
  return (
    <span className="inline-flex shrink-0">
      <Button type="button" variant="ghost" size="icon" aria-label={`Play ${label}`} onClick={() => void speaker.play(text)}>
        {busy ? <Loader2 className="animate-spin" /> : <Volume2 />}
      </Button>
      {slow && (
        <Button type="button" variant="ghost" size="icon" aria-label={`Play ${label} slowly`} onClick={() => void speaker.play(text, { slow: true })}>
          <Turtle />
        </Button>
      )}
    </span>
  );
}

export function LineRow({ line, pinyin, speaker, note, className }: {
  line: Line;
  pinyin: boolean;
  speaker: Speaker;
  note?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-3", className)}>
      <div className="min-w-0 space-y-1">
        <p className="text-xl font-semibold"><Hanzi line={line} pinyin={pinyin} /></p>
        <p className="text-sm">{line.english}</p>
        {note && <p className="text-sm text-muted-foreground">{note}</p>}
      </div>
      <PlayButtons text={line.hanzi} speaker={speaker} />
    </div>
  );
}

export function AudioProblem({ speaker }: { speaker: Speaker }) {
  if (!speaker.problem) return null;
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {speaker.problem === "blocked"
        ? "Your browser paused the audio. Press play to hear it."
        : "Audio is unavailable right now. You can carry on by reading."}
    </p>
  );
}
