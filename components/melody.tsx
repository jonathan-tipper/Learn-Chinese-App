"use client";

import { useEffect, useMemo, useState } from "react";
import { Ear } from "lucide-react";
import { Button } from "@/components/ui/button";
import { type PitchPoint, compareMelody, median, runs, trackPitch } from "@/lib/pitch";
import { coachRecording } from "@/lib/use-speaker";
import { type Take, toSpeechSamples } from "@/lib/use-voice-input";
import { SPEECH_RATE } from "@/lib/wav";

const WIDTH = 320;
const HEIGHT = 96;
const REACH = 8;

/** One voice as line segments, stretched to the full width. Centred on its own middle pitch unless it is placed from 0 to 1. */
function segments(points: PitchPoint[], placed: boolean) {
  if (points.length < 2) return [];
  const start = points[0].time;
  const length = points.at(-1)!.time - start || 1;
  const centre = median(points.map((point) => point.pitch));
  return runs(points).filter((run) => run.length > 1).map((run) => run.map((point) => {
    const x = 6 + ((point.time - start) / length) * (WIDTH - 12);
    if (placed) return `${x.toFixed(1)},${(HEIGHT - 10 - Math.max(-0.08, Math.min(1.08, point.pitch)) * (HEIGHT - 20)).toFixed(1)}`;
    const y = HEIGHT / 2 - (Math.max(-REACH, Math.min(REACH, point.pitch - centre)) / REACH) * (HEIGHT / 2 - 6);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" "));
}

export function PitchChart({ coach, learner, label, placed = false }: {
  coach: PitchPoint[];
  learner: PitchPoint[];
  label: string;
  /** Pitches run from 0 (lowest for this voice) to 1 (highest), so height can be compared too. */
  placed?: boolean;
}) {
  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={label} className="h-auto w-full max-w-md rounded-md border bg-card">
      {segments(coach, placed).map((points) => <polyline key={points} points={points} fill="none" stroke="hsl(var(--muted-foreground))" strokeOpacity={0.45} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" />)}
      {segments(learner, placed).map((points) => <polyline key={points} points={points} fill="none" stroke="hsl(var(--crimson))" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />)}
    </svg>
  );
}

export function PitchKey({ against = "Coach" }: { against?: string }) {
  return (
    <p aria-hidden className="flex gap-4 text-xs text-muted-foreground">
      <span className="flex items-center gap-1.5"><span className="h-2 w-5 rounded-full bg-muted-foreground/45" />{against}</span>
      <span className="flex items-center gap-1.5"><span className="h-[3px] w-5 rounded-full bg-crimson" />You</span>
    </p>
  );
}

export function HearYourself({ audio }: { audio: Blob | null }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!audio) return;
    const next = URL.createObjectURL(audio);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [audio]);
  if (!audio || !url) return null;
  return <Button type="button" variant="outline" size="sm" onClick={() => void new Audio(url).play().catch(() => undefined)}><Ear />Hear yourself</Button>;
}

function advice(coach: PitchPoint[], learner: PitchPoint[]) {
  const result = compareMelody(coach, learner);
  if (!result) return "Too little was voiced to compare. Say it a little louder and longer.";
  if (result.movement < 0.55) return "Your voice stayed flatter than the coach’s. Make the rises and falls bigger than feels natural.";
  if (result.match > 0.7) return "Your melody follows the coach’s closely.";
  return "Look for where the lines part, then listen to both and try again.";
}

/** The learner's pitch over the coach's for the same phrase. */
export function Melody({ text, take }: { text: string; take: Take }) {
  const [coach, setCoach] = useState<PitchPoint[] | null>(null);

  useEffect(() => {
    if (!take.pitch.length) return;
    let active = true;
    const context = new AudioContext();
    void (async () => {
      const points = trackPitch(await toSpeechSamples(context, await coachRecording(text)), SPEECH_RATE);
      if (active) setCoach(points);
    })().catch(() => undefined).finally(() => void context.close());
    return () => { active = false; };
  }, [text, take]);

  const summary = useMemo(() => coach && advice(coach, take.pitch), [coach, take]);
  return (
    <div className="space-y-2">
      {coach && summary && (
        <>
          <h3 className="text-sm font-semibold">Melody</h3>
          <PitchChart coach={coach} learner={take.pitch} label={`Your pitch compared with the coach’s. ${summary}`} />
          <PitchKey />
          <p className="text-sm">{summary}</p>
        </>
      )}
      <HearYourself audio={take.audio} />
    </div>
  );
}
