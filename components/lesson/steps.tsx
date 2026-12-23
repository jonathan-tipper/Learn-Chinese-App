"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Eye, Lightbulb, Loader2, RotateCcw, Target, Turtle, Volume2, X } from "lucide-react";
import { AnswerBox } from "@/components/lesson/answer-box";
import { CharacterWriter } from "@/components/lesson/character-writer";
import { FeedbackCard } from "@/components/lesson/feedback-card";
import { AudioProblem, Hanzi, LineRow, PlayButtons } from "@/components/lesson/line-text";
import { SpokenFeedback } from "@/components/spoken-feedback";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { authedFetch } from "@/lib/authed-fetch";
import { type Lesson, MAX_REHEARSAL_TURNS, checkTyped, listeningOptions } from "@/lib/lesson";
import type { PronunciationScore } from "@/lib/pronunciation";
import type { Speaker } from "@/lib/use-speaker";
import type { Take } from "@/lib/use-voice-input";
import { cn } from "@/lib/utils";

export interface StepProps {
  lesson: Lesson;
  pinyin: boolean;
  speaker: Speaker;
  busy: boolean;
  /** Save the result and move on. */
  onDone: (correct: number, total: number) => void;
  /** Send an action to the lesson. Resolves null if it failed; the page shows why. */
  act: (body: Record<string, unknown>) => Promise<Lesson | null>;
}

function Counter({ index, total }: { index: number; total: number }) {
  return <p className="text-sm text-muted-foreground">{index + 1} of {total}</p>;
}

export function BriefStep({ lesson, pinyin, speaker, busy, onDone }: StepProps) {
  const { content } = lesson;
  return (
    <div className="space-y-6">
      <p className="text-base leading-relaxed">{content.scene}</p>
      <section className="space-y-2">
        <h2 className="font-semibold">By the end you can</h2>
        <ul className="space-y-1.5">
          {content.goals.map((goal) => (
            <li key={goal} className="flex gap-2 text-sm"><Target className="mt-0.5 h-4 w-4 shrink-0 text-jade" />{goal}</li>
          ))}
        </ul>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">What to say</h2>
        <AudioProblem speaker={speaker} />
        <Card>
          <CardContent className="divide-y p-0">
            {content.phrases.map((phrase) => (
              <LineRow key={phrase.hanzi} line={phrase} note={phrase.note} pinyin={pinyin} speaker={speaker} className="p-4" />
            ))}
          </CardContent>
        </Card>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">Good to know</h2>
        <ul className="space-y-2">
          {content.tips.map((tip) => (
            <li key={tip} className="flex gap-2 text-sm leading-relaxed"><Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />{tip}</li>
          ))}
        </ul>
      </section>
      <Button size="lg" disabled={busy} onClick={() => onDone(0, 0)}>Start practising<ArrowRight /></Button>
    </div>
  );
}

function Options({ options, answer, chosen, onChoose }: { options: string[]; answer: number; chosen: number | null; onChoose: (index: number) => void }) {
  return (
    <div className="grid gap-2">
      {options.map((option, index) => (
        <button
          key={option}
          type="button"
          disabled={chosen !== null}
          onClick={() => onChoose(index)}
          className={cn(
            "flex min-h-12 items-center justify-between gap-3 rounded-lg border px-4 py-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            chosen === null && "hover:bg-accent",
            chosen !== null && index === answer && "border-jade bg-jade/10",
            chosen === index && index !== answer && "border-destructive bg-destructive/10"
          )}
        >
          {option}
          {chosen !== null && index === answer && <Check aria-label="Right answer" className="h-4 w-4 shrink-0 text-jade" />}
          {chosen === index && index !== answer && <X aria-label="Your answer" className="h-4 w-4 shrink-0 text-destructive" />}
        </button>
      ))}
    </div>
  );
}

export function ListenStep({ lesson, pinyin, speaker, busy, onDone }: StepProps) {
  const { exchanges, partner } = lesson.content;
  const [index, setIndex] = useState(0);
  const [chosen, setChosen] = useState<number | null>(null);
  const [showText, setShowText] = useState(false);
  const [score, setScore] = useState({ correct: 0, total: 0 });
  const { heard } = exchanges[index];
  const options = listeningOptions(exchanges, index);
  const last = index === exchanges.length - 1;

  function choose(option: number) {
    setChosen(option);
    // Reading the words is still practice, but it is not listening.
    if (!showText) setScore((value) => ({ correct: value.correct + Number(options[option] === heard.english), total: value.total + 1 }));
  }

  function next() {
    if (last) return onDone(score.correct, score.total);
    const following = exchanges[index + 1].heard.hanzi;
    setIndex(index + 1);
    setChosen(null);
    setShowText(false);
    void speaker.play(following);
  }

  return (
    <div className="space-y-5">
      <Counter index={index} total={exchanges.length} />
      <div className="space-y-3 text-center">
        <p className="text-sm text-muted-foreground">{partner} says:</p>
        <div className="flex justify-center gap-2">
          <Button size="lg" onClick={() => void speaker.play(heard.hanzi)}>
            {speaker.playing === heard.hanzi ? <Loader2 className="animate-spin" /> : <Volume2 />}Play
          </Button>
          <Button size="lg" variant="outline" onClick={() => void speaker.play(heard.hanzi, { slow: true })}><Turtle />Slowly</Button>
        </div>
        {(showText || chosen !== null) && <p className="text-2xl font-semibold"><Hanzi line={heard} pinyin={pinyin} /></p>}
        <div className="flex justify-center"><AudioProblem speaker={speaker} /></div>
        {!showText && chosen === null && (
          <Button variant="ghost" size="sm" onClick={() => setShowText(true)}><Eye />Show the words</Button>
        )}
      </div>
      <h2 className="font-semibold">What do they mean?</h2>
      <Options key={index} options={options} answer={options.indexOf(heard.english)} chosen={chosen} onChoose={choose} />
      {chosen !== null && (
        <Button disabled={busy} onClick={next}>{last ? "Continue to speaking" : "Next"}<ArrowRight /></Button>
      )}
    </div>
  );
}

const PASS_SCORE = 80;

type SpokenResult = { passed: boolean; message: string; score?: PronunciationScore; take?: Take };

export function SpeakStep({ lesson, pinyin, speaker, busy, onDone }: StepProps) {
  const { phrases } = lesson.content;
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [result, setResult] = useState<SpokenResult | null>(null);
  const [scoring, setScoring] = useState(false);
  const [passed, setPassed] = useState<Set<number>>(new Set());
  const phrase = phrases[index];
  const last = index === phrases.length - 1;
  const showAnswer = revealed || result !== null;

  function record(next: SpokenResult) {
    // From memory only counts before the answer has been shown.
    if (next.passed && !showAnswer) setPassed((value) => new Set(value).add(index));
    setResult(next);
  }

  async function answer(text: string, take?: Take) {
    const typed = checkTyped(phrase, text);
    if (!take) {
      record({
        passed: typed === "exact" || typed === "pinyin",
        message: {
          exact: "Just like that.",
          pinyin: "Try it in characters next time.",
          tones: `Right sounds, but check the tones. You wrote: ${text}`,
          different: `Yours may still work, so compare them. You wrote: ${text}`
        }[typed]
      });
      return true;
    }
    setScoring(true);
    try {
      const response = await authedFetch("/api/speech/score", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target: phrase.hanzi, transcript: text, ...(lesson.sessionId ? { sessionId: lesson.sessionId } : {}) })
      });
      if (!response.ok) throw new Error("Scoring unavailable");
      const score = await response.json() as PronunciationScore;
      record({ passed: score.score >= PASS_SCORE, message: `Heard: ${text}`, score, take });
    } catch {
      record({ passed: typed === "exact", message: `Heard: ${text}`, take });
    } finally {
      setScoring(false);
    }
    return true;
  }

  function next() {
    if (last) return onDone(passed.size, phrases.length);
    setIndex(index + 1);
    setRevealed(false);
    setResult(null);
  }

  return (
    <div className="space-y-5">
      <Counter index={index} total={phrases.length} />
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">Say this in Chinese:</p>
        <h2 className="text-xl font-semibold">{phrase.english}</h2>
      </div>
      {showAnswer
        ? <Card><CardContent className="p-4"><LineRow line={phrase} note={phrase.note} pinyin={pinyin} speaker={speaker} /></CardContent></Card>
        : <Button variant="outline" size="sm" onClick={() => setRevealed(true)}><Eye />Show me</Button>}
      <AudioProblem speaker={speaker} />
      <AnswerBox key={index} label={`Your answer: ${phrase.english}`} placeholder="Speak, or type characters or pinyin" submitLabel="Check" busy={scoring} onListen={speaker.stop} onAnswer={answer} />
      <p className="text-xs text-muted-foreground">Your recording is sent to OpenAI to be turned into text. This app does not store it.</p>
      {result && (
        <div role="status" className="space-y-3">
          <p className="text-sm"><span className="font-semibold">{result.passed ? result.take ? "Understood." : "Right." : "Not quite."}</span> {result.message}</p>
          {result.take && <SpokenFeedback target={phrase.hanzi} score={result.score} take={result.take} />}
        </div>
      )}
      <Button variant={result ? "default" : "ghost"} disabled={busy || scoring} onClick={next}>
        {last ? "Continue to reading" : result ? "Next" : "Skip this one"}<ArrowRight />
      </Button>
    </div>
  );
}

export function ReadStep({ lesson, pinyin, speaker, busy, onDone }: StepProps) {
  const { reading } = lesson.content;
  const [chosen, setChosen] = useState<number | null>(null);
  const [helped, setHelped] = useState(false);
  const answered = chosen !== null;
  return (
    <div className="space-y-5">
      <Card>
        <CardContent className="space-y-3 p-5">
          <p className="text-sm font-medium text-muted-foreground">{reading.title}</p>
          {reading.lines.map((line) => (
            <div key={line.hanzi} className="flex items-start justify-between gap-2">
              <div>
                <p className="text-lg"><Hanzi line={line} pinyin={helped || (answered && pinyin)} /></p>
                {answered && <p className="text-sm text-muted-foreground">{line.english}</p>}
              </div>
              {answered && <PlayButtons text={line.hanzi} speaker={speaker} slow={false} />}
            </div>
          ))}
        </CardContent>
      </Card>
      {!answered && !helped && <Button variant="ghost" size="sm" onClick={() => setHelped(true)}><Eye />Show pinyin</Button>}
      <AudioProblem speaker={speaker} />
      <h2 className="font-semibold">{reading.question}</h2>
      <Options options={reading.options} answer={reading.answer} chosen={chosen} onChoose={setChosen} />
      {answered && (
        <>
          <p role="status" className="text-sm leading-relaxed">{reading.explain}</p>
          <Button disabled={busy} onClick={() => onDone(Number(chosen === reading.answer), 1)}>Continue to writing<ArrowRight /></Button>
        </>
      )}
    </div>
  );
}

/** Few enough misses to say the learner can write it. */
const WRITTEN_WELL = 3;

export function WriteStep({ lesson, pinyin, speaker, busy, onDone, act }: StepProps) {
  const { writing, phrases } = lesson.content;
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState({ correct: 0, total: 0 });
  const character = writing.characters[index];

  if (character) {
    const source = [writing.sample, ...phrases].find((line) => line.hanzi.includes(character));
    const reading = source ? source.pinyin[Array.from(source.hanzi).indexOf(character)] : "";
    return (
      <div className="space-y-5">
        <Counter index={index} total={writing.characters.length + 1} />
        <h2 className="font-semibold">Write it by hand</h2>
        <CharacterWriter
          key={character}
          character={character}
          reading={reading}
          onDone={(mistakes) => {
            if (mistakes !== null) setScore((value) => ({ correct: value.correct + Number(mistakes <= WRITTEN_WELL), total: value.total + 1 }));
            setIndex(index + 1);
          }}
        />
      </div>
    );
  }

  const feedback = lesson.writing?.feedback;
  return (
    <div className="space-y-5">
      <Counter index={writing.characters.length} total={writing.characters.length + 1} />
      <div className="space-y-1">
        <h2 className="font-semibold">Write a message</h2>
        <p className="text-sm leading-relaxed">{writing.prompt}</p>
      </div>
      <AnswerBox
        label="Your message"
        placeholder="Type in Chinese, or speak and check it"
        submitLabel="Check"
        initial={lesson.writing?.text}
        reviewSpeech
        lessonId={lesson.id}
        keepText
        busy={busy}
        onAnswer={async (text) => Boolean(await act({ action: "write", text }))}
      />
      {feedback && <div role="status"><FeedbackCard feedback={feedback} pinyin={pinyin} speaker={speaker} /></div>}
      <AudioProblem speaker={speaker} />
      <Button
        variant={feedback ? "default" : "ghost"}
        disabled={busy}
        onClick={() => {
          const assessed = feedback && feedback.verdict !== "compare";
          onDone(score.correct + Number(assessed && feedback.verdict !== "unclear"), score.total + Number(Boolean(assessed)));
        }}
      >
        {feedback ? "Continue to the rehearsal" : "Skip the message"}<ArrowRight />
      </Button>
    </div>
  );
}

export function RehearseStep({ lesson, pinyin, speaker, busy, onDone, act }: StepProps) {
  const { content, rehearsal } = lesson;
  const [started, setStarted] = useState(rehearsal.turns.length > 0);
  const [listenOnly, setListenOnly] = useState(false);
  const [shown, setShown] = useState<Set<number>>(new Set());
  const [help, setHelp] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  /** Read when their line ends, which can be after the learner changed their mind. */
  const handsFreeNow = useRef(false);
  const [listenKey, setListenKey] = useState(0);
  const opening = content.exchanges[0].heard;
  const partnerLine = rehearsal.turns.at(-1)?.partner ?? opening;
  const exchange = content.exchanges.find((item) => item.heard.hanzi === partnerLine.hanzi);
  const scripted = rehearsal.turns.some((turn) => turn.scripted);
  const end = useRef<HTMLDivElement | null>(null);
  const turnCount = rehearsal.turns.length;

  // Keep the newest reply and the answer box in view.
  useEffect(() => {
    if (turnCount > 0) end.current?.scrollIntoView({ block: "end" });
  }, [turnCount]);

  /** Say their line. Hands-free, the microphone opens as soon as they finish. */
  async function partnerSays(text: string, finished = false) {
    if (await speaker.play(text) && handsFreeNow.current && !finished) setListenKey((key) => key + 1);
  }

  if (!started) {
    return (
      <div className="space-y-5">
        <p className="leading-relaxed">{content.scene}</p>
        <p className="text-sm text-muted-foreground">
          You are talking to: <span className="font-medium text-foreground">{content.partner}</span>. Answer by voice, in characters or in pinyin. If you get stuck, ask for help.
        </p>
        <Button size="lg" onClick={() => { setStarted(true); void partnerSays(opening.hanzi); }}>Start the rehearsal<ArrowRight /></Button>
      </div>
    );
  }

  const partnerBubble = (line: typeof opening, position: number) => {
    const visible = !listenOnly || shown.has(position);
    return (
      <div className="max-w-[88%] space-y-1 rounded-2xl rounded-tl-sm border bg-card px-4 py-3">
        <div className="flex items-start gap-1">
          <p className="min-w-0 flex-1 text-lg">{visible ? <Hanzi line={line} pinyin={pinyin} /> : <span className="text-muted-foreground">Listen…</span>}</p>
          <PlayButtons text={line.hanzi} label={visible ? undefined : "their line"} speaker={speaker} />
        </div>
        {shown.has(position)
          ? <p className="text-sm text-muted-foreground">{line.english}</p>
          : <button type="button" className="min-h-8 text-xs text-muted-foreground underline underline-offset-2" onClick={() => setShown((value) => new Set(value).add(position))}>
            {visible ? "Show English" : "Show the words"}
          </button>}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <ul aria-label="Goals" className="flex flex-wrap gap-2">
        {content.goals.map((goal, index) => {
          const met = rehearsal.goalsMet.includes(index);
          return (
            <li key={goal} className={cn("flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs", met && "border-jade bg-jade/10")}>
              {met ? <Check aria-label="Done" className="h-3 w-3 text-jade" /> : <Target className="h-3 w-3 text-muted-foreground" />}{goal}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap gap-x-5">
        <label className="flex min-h-9 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-4 w-4 accent-current"
            checked={handsFree}
            onChange={(event) => {
              setHandsFree(event.target.checked);
              handsFreeNow.current = event.target.checked;
              if (event.target.checked && !rehearsal.finished) void partnerSays(partnerLine.hanzi);
            }}
          />
          Hands-free: listen after they speak
        </label>
        <label className="flex min-h-9 items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-current" checked={listenOnly} onChange={(event) => { setListenOnly(event.target.checked); setShown(new Set()); }} />
          Hide their words, so I have to listen
        </label>
      </div>
      {scripted && <p className="text-sm text-muted-foreground">Live coaching is unavailable right now, so the other person is following a script.</p>}
      <AudioProblem speaker={speaker} />
      <div className="space-y-3" role="log" aria-label="Conversation">
        {partnerBubble(opening, 0)}
        {rehearsal.turns.map((turn, index) => (
          <div key={index} className="space-y-3">
            <div className="ml-auto w-fit max-w-[88%] rounded-2xl rounded-tr-sm bg-primary px-4 py-3 text-primary-foreground">
              <p lang="zh-CN" className="hanzi-text text-lg">{turn.said}</p>
            </div>
            <FeedbackCard feedback={turn.feedback} pinyin={pinyin} speaker={speaker} />
            {partnerBubble(turn.partner, index + 1)}
          </div>
        ))}
      </div>
      {rehearsal.finished ? (
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => onDone(scripted ? 0 : rehearsal.goalsMet.length, scripted ? 0 : content.goals.length)}>Finish<ArrowRight /></Button>
          <Button variant="outline" disabled={busy} onClick={() => { setShown(new Set()); void act({ action: "restart" }); }}><RotateCcw />Do it again</Button>
        </div>
      ) : (
        <div className="space-y-3">
          <AnswerBox
            label="Your reply"
            placeholder="Your reply"
            submitLabel="Reply"
            busy={busy}
            listenKey={listenKey}
            lessonId={lesson.id}
            onListen={speaker.stop}
            onAnswer={async (message) => {
              const updated = await act({ action: "rehearse", turn: rehearsal.turns.length, message });
              const reply = updated?.rehearsal.turns.at(-1)?.partner;
              if (!reply) return false;
              setHelp(false);
              void partnerSays(reply.hanzi, updated.rehearsal.finished);
              return true;
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" size="sm" aria-expanded={help} onClick={() => setHelp(!help)}><Lightbulb />{help ? "Hide help" : "I’m stuck"}</Button>
            {rehearsal.turns.length > 0 && <Button variant="ghost" size="sm" disabled={busy} onClick={() => onDone(scripted ? 0 : rehearsal.goalsMet.length, scripted ? 0 : content.goals.length)}>End here</Button>}
            <span className="text-xs text-muted-foreground">{rehearsal.turns.length} of up to {MAX_REHEARSAL_TURNS} replies</span>
          </div>
          <div ref={end} className="scroll-mb-24" />
          {help && (
            <Card>
              <CardContent className="divide-y p-0">
                {exchange && <p className="p-4 text-sm"><span className="font-semibold">Try:</span> {exchange.cue}</p>}
                {(exchange ? [exchange.reply, ...content.phrases.filter((phrase) => phrase.hanzi !== exchange.reply.hanzi).slice(0, 2)] : content.phrases).map((line) => (
                  <LineRow key={line.hanzi} line={line} pinyin={pinyin} speaker={speaker} className="p-4" />
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
