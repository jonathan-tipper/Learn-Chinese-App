"use client";

import Link from "next/link";
import { Melody } from "@/components/melody";
import type { PronunciationScore, SyllableStatus } from "@/lib/pronunciation";
import type { Take } from "@/lib/use-voice-input";
import { cn } from "@/lib/utils";

const STYLES: Record<SyllableStatus, string> = {
  match: "border-jade/50 bg-jade/10",
  tone: "border-amber-500/60 bg-amber-500/10",
  sound: "border-destructive/50 bg-destructive/10",
  missing: "border-dashed text-muted-foreground",
  extra: "border-dotted text-muted-foreground"
};
const LABELS: Record<SyllableStatus, string> = { match: "Clear", tone: "Tone", sound: "Sound", missing: "Not heard", extra: "Extra" };

/** What was heard syllable by syllable, and how the melody compares with the coach's. */
export function SpokenFeedback({ target, score, take }: { target: string; score?: PronunciationScore; take?: Take }) {
  return (
    <div className="space-y-3">
      {score && (
        <>
          <div className="flex flex-wrap gap-2">
            {score.results.map((item, position) => (
              <div key={position} className={cn("rounded-md border px-2 py-1 text-center", STYLES[item.status])}>
                <div lang="zh-CN" className="hanzi-text text-lg">{(item.target ?? item.heard)?.hanzi}</div>
                <div className="text-xs">{(item.target ?? item.heard)?.pinyin}</div>
                <div className="text-xs text-muted-foreground">{LABELS[item.status]}</div>
              </div>
            ))}
          </div>
          {score.tips.slice(0, 2).map((tip) => <p key={tip} className="text-sm text-muted-foreground">{tip}</p>)}
        </>
      )}
      {take && <Melody text={target} take={take} />}
      {score && (
        <p className="text-xs text-muted-foreground">
          “Clear” means the word was understood. Recognition can miss a wrong tone, so compare the melody, or{" "}
          <Link href="/tone-practice" className="underline underline-offset-2">check single tones</Link>.
        </p>
      )}
    </div>
  );
}
