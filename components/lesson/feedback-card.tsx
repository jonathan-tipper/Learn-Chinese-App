"use client";

import { LineRow } from "@/components/lesson/line-text";
import type { Feedback } from "@/lib/lesson";
import type { Speaker } from "@/lib/use-speaker";
import { cn } from "@/lib/utils";

const VERDICTS: Record<Feedback["verdict"], { label: string; style: string }> = {
  natural: { label: "Sounds natural", style: "border-jade/50 bg-jade/5" },
  understood: { label: "Clear, but could sound better", style: "border-amber-500/50 bg-amber-500/5" },
  unclear: { label: "Hard to follow", style: "border-destructive/50 bg-destructive/5" },
  compare: { label: "Check it yourself", style: "border-border bg-muted/40" }
};

export function FeedbackCard({ feedback, pinyin, speaker }: { feedback: Feedback; pinyin: boolean; speaker: Speaker }) {
  const verdict = VERDICTS[feedback.verdict];
  return (
    <div className={cn("space-y-2 rounded-lg border p-3 text-sm", verdict.style)}>
      <p><span className="font-semibold">{verdict.label}.</span> {feedback.note}</p>
      {feedback.better && <LineRow line={feedback.better} pinyin={pinyin} speaker={speaker} />}
    </div>
  );
}
