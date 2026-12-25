"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type HanziWriter from "hanzi-writer";
import { CheckCircle2, Eye, PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Few enough misses to say the learner can write it. */
export const WRITTEN_WELL = 3;

const SIZE = 260;
type Stage = "loading" | "trace" | "memory" | "done" | "unavailable";

const INSTRUCTIONS: Record<Stage, string> = {
  loading: "Loading strokes…",
  trace: "Trace it. Follow the grey shape, one stroke at a time.",
  memory: "Now from memory. A hint appears if you get stuck.",
  done: "",
  unavailable: "Stroke order is not available for this character. You can skip it."
};

/** Write one character with a finger, pen or mouse: trace it first, then from memory. */
export function CharacterWriter({ character, reading, onDone }: {
  character: string;
  reading: string;
  /** `mistakes` is null when the character was skipped. */
  onDone: (mistakes: number | null) => void;
}) {
  const target = useRef<HTMLDivElement | null>(null);
  const writer = useRef<HanziWriter | null>(null);
  const [stage, setStage] = useState<Stage>("loading");
  const [mistakes, setMistakes] = useState(0);

  const quiz = useCallback((next: "trace" | "memory") => {
    const current = writer.current;
    if (!current) return;
    setStage(next);
    void current.hideCharacter({ duration: 0 });
    void (next === "trace" ? current.showOutline({ duration: 0 }) : current.hideOutline({ duration: 0 }));
    void current.quiz({
      showHintAfterMisses: next === "trace" ? 1 : 2,
      onComplete: ({ totalMistakes }) => {
        if (next === "trace") return window.setTimeout(() => { if (writer.current === current) quiz("memory"); }, 700);
        setMistakes(totalMistakes);
        setStage("done");
      }
    });
  }, []);

  useEffect(() => {
    let active = true;
    const element = target.current;
    void (async () => {
      try {
        const [{ default: Writer }, response] = await Promise.all([
          import("hanzi-writer"),
          fetch(`/strokes/${encodeURIComponent(character)}`)
        ]);
        if (!response.ok) throw new Error("No stroke data");
        const data = await response.json();
        if (!active || !element) return;
        const colour = (token: string) => {
          const [h, s, l] = getComputedStyle(document.documentElement).getPropertyValue(token).trim().split(/\s+/).map(parseFloat);
          const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
          const channel = (n: number) => {
            const k = (n + h / 30) % 12;
            return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0");
          };
          return `#${channel(0)}${channel(8)}${channel(4)}`;
        };
        writer.current = Writer.create(element, character, {
          width: SIZE,
          height: SIZE,
          padding: 12,
          showCharacter: false,
          strokeColor: colour("--foreground"),
          outlineColor: colour("--border"),
          drawingColor: colour("--crimson"),
          highlightColor: colour("--jade"),
          drawingWidth: 14,
          charDataLoader: () => data
        });
        quiz("trace");
      } catch {
        if (active) setStage("unavailable");
      }
    })();
    return () => {
      active = false;
      writer.current?.cancelQuiz();
      writer.current = null;
      element?.replaceChildren();
    };
  }, [character, quiz]);

  async function watch() {
    const current = writer.current;
    if (!current) return;
    const next = stage === "memory" ? "memory" : "trace";
    current.cancelQuiz();
    await current.animateCharacter();
    if (writer.current === current) quiz(next);
  }

  return (
    <div className="flex flex-col items-center gap-4">
      <p className="text-center">
        <span lang="zh-CN" className="hanzi-text text-3xl font-semibold">{stage === "memory" ? "？" : character}</span>
        <span className="ml-2 text-muted-foreground">{reading}</span>
      </p>
      <div
        ref={target}
        role="img"
        aria-label={`Drawing area for ${character}, ${reading}`}
        className="relative touch-none rounded-lg border bg-card"
        style={{
          width: SIZE,
          height: SIZE,
          backgroundImage: "linear-gradient(hsl(var(--border)),hsl(var(--border))),linear-gradient(hsl(var(--border)),hsl(var(--border)))",
          backgroundSize: "1px 100%,100% 1px",
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat"
        }}
      />
      <p role="status" className="min-h-10 text-center text-sm text-muted-foreground">
        {stage === "done"
          ? mistakes === 0 ? "Every stroke right, from memory." : `Written from memory with ${mistakes} missed ${mistakes === 1 ? "stroke" : "strokes"}.`
          : INSTRUCTIONS[stage]}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {(stage === "trace" || stage === "memory") && (
          <Button type="button" variant="outline" size="sm" onClick={() => void watch()}><Eye />Watch it</Button>
        )}
        {stage === "done" ? (
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => quiz("memory")}><PenLine />Write it again</Button>
            <Button type="button" size="sm" onClick={() => onDone(mistakes)}><CheckCircle2 />Next</Button>
          </>
        ) : (
          <Button type="button" variant="ghost" size="sm" onClick={() => onDone(null)}>Skip</Button>
        )}
      </div>
    </div>
  );
}
