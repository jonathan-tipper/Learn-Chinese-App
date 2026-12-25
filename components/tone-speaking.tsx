"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, RotateCcw, Volume2 } from "lucide-react";
import { HearYourself, PitchChart, PitchKey } from "@/components/melody";
import { MicButton } from "@/components/mic-button";
import { AudioProblem } from "@/components/lesson/line-text";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { authedFetch } from "@/lib/authed-fetch";
import { type PitchPoint, type ToneReading, type VoiceRange, TONE_SHAPES, readTone, voiceRange } from "@/lib/pitch";
import { type ToneWord, TONE_ADVICE, spokenToneRound } from "@/lib/spoken-tones";
import { useSpeaker } from "@/lib/use-speaker";
import { type Take, useVoiceInput } from "@/lib/use-voice-input";

const VOICE_KEY = "learn-chinese:voice-pitches";
const MAX_PITCHES = 600;
/** Judging needs to know how high and low this voice goes, so the first words only calibrate. */
const WARM_UP = 4;

function savedPitches(): number[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(VOICE_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((item): item is number => Number.isFinite(item)) : [];
  } catch {
    return [];
  }
}

/** The textbook shape, drawn behind the learner's voice. */
function idealShape(tone: ToneWord["tone"]): PitchPoint[] {
  return TONE_SHAPES[tone][0].map((height, index) => ({ time: index * 0.03, pitch: height }));
}

type Attempt = { take: Take; reading: ToneReading | null; range: VoiceRange | null };

export function ToneSpeaking() {
  const speaker = useSpeaker();
  const [words, setWords] = useState<ToneWord[]>([]);
  const [index, setIndex] = useState(0);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [correct, setCorrect] = useState<Set<number>>(new Set());
  const [judged, setJudged] = useState<Set<number>>(new Set());
  const pitches = useRef<number[]>([]);
  const warm = useRef(false);
  const session = useRef<Promise<string | null> | null>(null);

  useEffect(() => {
    pitches.current = savedPitches();
    warm.current = voiceRange(pitches.current) !== null && pitches.current.length >= 150;
    setWords(spokenToneRound());
  }, []);

  const word = words[index];
  const voice = useVoiceInput((_, take) => {
    if (!word) return;
    const range = warm.current || index >= WARM_UP ? voiceRange(pitches.current) : null;
    const reading = readTone(take.pitch, range);
    const canJudge = Boolean(range && reading?.sure);
    setAttempt({ take, reading, range });

    // Only learn the voice from the first try at each word, so one word cannot dominate.
    if (!attempt) {
      pitches.current = [...pitches.current, ...take.pitch.map((point) => Math.round(point.pitch * 10) / 10)].slice(-MAX_PITCHES);
      try { localStorage.setItem(VOICE_KEY, JSON.stringify(pitches.current)); } catch { /* Judging just starts later next time. */ }
    }
    if (!canJudge || !reading) return;
    if (!judged.has(index)) void record(word, reading.tone);
    setJudged((value) => new Set(value).add(index));
    if (reading.tone === word.tone) setCorrect((value) => new Set(value).add(index));
  }, { transcribe: false });

  /** Counts towards practice time, and tells the coach which tones to work on. */
  async function record(target: ToneWord, heardTone: number) {
    session.current ??= authedFetch("/api/session/start", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "quick" })
    }).then(async (response) => response.ok ? (await response.json() as { sessionId: string }).sessionId : null).catch(() => null);
    const sessionId = await session.current;
    if (!sessionId) { session.current = null; return; }
    await authedFetch("/api/speech/score", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ target: target.hanzi, heardTone, sessionId })
    }).catch(() => undefined);
  }

  function next() {
    voice.cancel();
    speaker.stop();
    setAttempt(null);
    setIndex(index + 1);
  }

  if (!words.length) return null;
  if (voice.supported === false) return <p className="text-sm text-muted-foreground">This browser cannot use a microphone. Try the listening drill instead.</p>;

  if (!word) {
    return (
      <Card>
        <CardContent className="space-y-4 p-6">
          <h2 className="text-lg font-semibold">Round finished</h2>
          <p className="text-sm">
            {judged.size ? `${correct.size} of ${judged.size} tones came through clearly.` : "Your voice is measured now, so the next round can check every tone."}
          </p>
          <Button onClick={() => {
            warm.current = true;
            setWords(spokenToneRound());
            setIndex(0);
            setCorrect(new Set());
            setJudged(new Set());
          }}><RotateCcw />Go again</Button>
        </CardContent>
      </Card>
    );
  }

  const target = TONE_ADVICE[word.tone];
  const said = attempt?.take.pitch ?? [];
  const range = attempt?.range;
  const drawn = range ? said.map((point) => ({ ...point, pitch: (point.pitch - range.low) / (range.high - range.low) })) : said;
  // Before the voice is measured only the shape can be compared, so both are drawn around the middle.
  const placed = !attempt || Boolean(range);
  const shape = placed ? idealShape(word.tone) : idealShape(word.tone).map((point) => ({ ...point, pitch: point.pitch * 11 }));
  let verdict = "";
  if (attempt) {
    const { reading } = attempt;
    if (!reading) verdict = "Too short to measure. Hold the vowel a little longer.";
    else if (!attempt.range) verdict = `Compare your line with the shape. ${target.how}`;
    else if (reading.tone === word.tone) verdict = reading.sure ? `Clear tone ${word.tone}.` : `Close to tone ${word.tone}. ${target.how}`;
    else verdict = `${reading.sure ? "That sounded like" : "That was between tones, closest to"} tone ${reading.tone}, ${TONE_ADVICE[reading.tone].name}. ${target.how}`;
  }

  return (
    <Card>
      <CardContent className="space-y-5 p-5">
        <p className="text-sm text-muted-foreground">{index + 1} of {words.length}</p>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p lang="zh-CN" className="hanzi-text text-5xl font-semibold">{word.hanzi}</p>
            <p className="mt-2"><span className="font-semibold">{word.pinyin}</span> <span className="text-muted-foreground">{word.english}</span></p>
            <p className="text-sm">Tone {word.tone}: {target.name}</p>
          </div>
          <Button variant="outline" onClick={() => void speaker.play(word.hanzi)}><Volume2 />Listen</Button>
        </div>
        <PitchChart
          coach={shape}
          learner={drawn}
          placed={placed}
          label={attempt ? `Your pitch over the shape of tone ${word.tone}. ${verdict}` : `The shape of tone ${word.tone}: ${target.name}`}
        />
        <PitchKey against="Target" />
        <AudioProblem speaker={speaker} />
        <div role="status" className="min-h-10 text-sm">{verdict || (index < WARM_UP && !warm.current ? "The first four words measure how high and low your voice goes." : target.how)}</div>
        {voice.error && <p role="alert" className="text-sm text-destructive">{voice.error}</p>}
        <div className="flex flex-wrap gap-2">
          <MicButton voice={voice} label="Say it" onStart={speaker.stop}>{voice.listening ? "Listening… tap to stop" : attempt ? "Say it again" : "Say it"}</MicButton>
          <HearYourself audio={attempt?.take.audio ?? null} />
          <Button variant={attempt ? "default" : "ghost"} onClick={next}>{attempt ? "Next" : "Skip"}<ArrowRight /></Button>
        </div>
        <p className="text-xs text-muted-foreground">Tones are measured on this device. This recording is not sent anywhere.</p>
      </CardContent>
    </Card>
  );
}
