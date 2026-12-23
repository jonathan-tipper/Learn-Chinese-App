"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, BookOpen, Check, Loader2, PartyPopper, RotateCcw } from "lucide-react";
import { BriefStep, ListenStep, ReadStep, RehearseStep, SpeakStep, type StepProps, WriteStep } from "@/components/lesson/steps";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { authedFetch } from "@/lib/authed-fetch";
import { type Lesson, type LessonStep, LESSON_STEPS, STEP_LABELS, nextStep } from "@/lib/lesson";
import { useSpeaker } from "@/lib/use-speaker";
import { cn } from "@/lib/utils";

const STEPS: Record<LessonStep, (props: StepProps) => React.ReactNode> = {
  brief: BriefStep,
  listen: ListenStep,
  speak: SpeakStep,
  read: ReadStep,
  write: WriteStep,
  rehearse: RehearseStep
};

const PINYIN_KEY = "lesson-pinyin";

function readPinyinChoice() {
  try {
    return localStorage.getItem(PINYIN_KEY) !== "off";
  } catch {
    return true;
  }
}

function describe(step: LessonStep, lesson: Lesson) {
  const result = lesson.steps[step];
  if (!result) return "Not done yet";
  return result.total ? `${result.correct} of ${result.total}` : "Practised";
}

/** The scored step that went worst, when it went badly enough to do again before the real thing. */
function weakestStep(lesson: Lesson) {
  const scored = LESSON_STEPS.flatMap((step) => {
    const result = lesson.steps[step];
    return result?.total ? [{ step, share: result.correct / result.total }] : [];
  }).sort((a, b) => a.share - b.share);
  return scored[0]?.share < 0.6 ? scored[0].step : null;
}

function Receipt({ lesson, onAgain }: { lesson: Lesson; onAgain: (step: LessonStep) => void }) {
  const saved = lesson.savedCards ?? 0;
  const weakest = weakestStep(lesson);
  const missed = LESSON_STEPS.find((step) => !lesson.steps[step]);
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <PartyPopper className="h-7 w-7 text-jade" />
        <h2 className="text-xl font-semibold">{weakest || missed ? "Good work today" : "You are ready to try this for real"}</h2>
        {(weakest || missed) && (
          <p className="text-sm">
            {weakest
              ? `${STEP_LABELS[weakest]} was the hardest part. Do that once more before the real thing.`
              : `You have not done “${STEP_LABELS[missed!]}” yet. Come back to it before the real thing.`}
          </p>
        )}
        <p className="text-sm text-muted-foreground">
          {saved > 0
            ? `${saved} new ${saved === 1 ? "card is" : "cards are"} in your review queue, so these phrases will stick.`
            : "These phrases are already in your review queue."}
        </p>
      </div>
      <Card>
        <CardContent className="divide-y p-0">
          {LESSON_STEPS.filter((step) => step !== "brief").map((step) => (
            <div key={step} className="flex min-h-12 items-center justify-between gap-3 px-4 py-2 text-sm">
              <span className="font-medium">{STEP_LABELS[step]}</span>
              <span className="flex items-center gap-2 text-muted-foreground">
                {describe(step, lesson)}
                <Button variant="ghost" size="sm" onClick={() => onAgain(step)}><RotateCcw />{lesson.steps[step] ? "Again" : "Try it"}</Button>
              </span>
            </div>
          ))}
        </CardContent>
      </Card>
      <div className="flex flex-wrap gap-2">
        <Button asChild><Link href="/review"><BookOpen />Review your cards</Link></Button>
        <Button asChild variant="outline"><Link href="/prepare">Prepare for something else</Link></Button>
        <Button asChild variant="ghost"><Link href="/">Home</Link></Button>
      </div>
    </div>
  );
}

export default function LessonPage() {
  const { id } = useParams<{ id: string }>();
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [view, setView] = useState<LessonStep | "receipt">("brief");
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pinyin, setPinyin] = useState(true);
  const speaker = useSpeaker();
  const retry = useRef<(() => void) | null>(null);
  const heading = useRef<HTMLHeadingElement | null>(null);

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const response = await authedFetch(`/api/lessons/${id}`);
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error);
      const loaded = data.lesson as Lesson;
      setLesson(loaded);
      setView(loaded.completedAt ? "receipt" : nextStep(loaded) ?? "rehearse");
    } catch (cause) {
      setLoadError(cause instanceof Error && cause.message ? cause.message : "Could not load this lesson. Check your connection.");
    }
  }, [id]);

  // On a phone the step row is wider than the screen.
  useEffect(() => {
    document.querySelector("[aria-current=step]")?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [view]);

  useEffect(() => {
    setPinyin(readPinyinChoice());
    void load();
  }, [load]);

  const act = useCallback(async (body: Record<string, unknown>): Promise<Lesson | null> => {
    setBusy(true);
    setError("");
    retry.current = null;
    try {
      const response = await authedFetch(`/api/lessons/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error ?? "That did not save. Try again.");
        return null;
      }
      setLesson(data.lesson as Lesson);
      return data.lesson as Lesson;
    } catch {
      setError("Could not reach your coach. Check your connection and try again.");
      return null;
    } finally {
      setBusy(false);
    }
  }, [id]);

  function show(next: LessonStep | "receipt") {
    speaker.stop();
    setError("");
    setView(next);
    window.scrollTo({ top: 0 });
    // Move focus with the content, so keyboard and screen reader users start at the new step.
    window.requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
  }

  async function finish() {
    const finished = await act({ action: "finish" });
    if (!finished) {
      retry.current = () => void finish();
      return;
    }
    // Home uses this to stop nudging in the evening.
    try { localStorage.setItem("lastSessionDate", new Date().toISOString().slice(0, 10)); } catch { /* Storage can be blocked. */ }
    show("receipt");
  }

  async function complete(step: LessonStep, correct: number, total: number) {
    const wasComplete = Boolean(lesson?.completedAt);
    const updated = await act({ action: "step", step, correct, total });
    if (!updated) {
      retry.current = () => void complete(step, correct, total);
      return;
    }
    if (wasComplete) return show("receipt");
    const following = LESSON_STEPS[LESSON_STEPS.indexOf(step) + 1];
    if (following) return show(following);
    await finish();
  }

  if (!lesson) {
    return loadError ? (
      <div className="space-y-4">
        <p role="alert">{loadError}</p>
        <div className="flex gap-2">
          <Button onClick={() => void load()}>Try again</Button>
          <Button asChild variant="outline"><Link href="/prepare">All situations</Link></Button>
        </div>
      </div>
    ) : (
      <div className="flex min-h-[40vh] items-center justify-center gap-2 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" />Loading your lesson…</div>
    );
  }

  const Step = view === "receipt" ? null : STEPS[view];
  const practised = LESSON_STEPS.some((step) => step !== "brief" && lesson.steps[step]);

  return (
    <div className="mx-auto max-w-2xl space-y-6 animate-fade-in">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <Button asChild variant="ghost" size="sm" className="-ml-3">
            <Link href={lesson.kind === "daily" ? "/" : "/prepare"}><ArrowLeft />{lesson.kind === "daily" ? "Home" : "Situations"}</Link>
          </Button>
          <Button
            variant="outline"
            size="sm"
            aria-pressed={pinyin}
            onClick={() => {
              setPinyin(!pinyin);
              try { localStorage.setItem(PINYIN_KEY, pinyin ? "off" : "on"); } catch { /* The choice still applies to this page. */ }
            }}
          >
            Pinyin {pinyin ? "on" : "off"}
          </Button>
        </div>
        <h1 className="text-2xl font-bold tracking-tight">{lesson.content.title}</h1>
        <nav aria-label="Lesson steps" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 scrollbar-none">
          {LESSON_STEPS.map((step) => (
            <button
              key={step}
              type="button"
              aria-current={view === step ? "step" : undefined}
              disabled={busy}
              onClick={() => show(step)}
              className={cn(
                "flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                view === step ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent"
              )}
            >
              {lesson.steps[step] && <Check aria-label="Done" className="h-3.5 w-3.5" />}
              {STEP_LABELS[step]}
            </button>
          ))}
        </nav>
      </div>

      <h2 ref={heading} tabIndex={-1} className="sr-only">{view === "receipt" ? "Lesson finished" : STEP_LABELS[view]}</h2>

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/50 bg-destructive/5 p-3 text-sm">
          {error}
          {retry.current && <Button size="sm" variant="outline" onClick={() => retry.current?.()}>Try again</Button>}
        </div>
      )}

      {Step && view !== "receipt"
        ? <Step key={view} lesson={lesson} pinyin={pinyin} speaker={speaker} busy={busy} act={act} onDone={(correct, total) => void complete(view, correct, total)} />
        : <Receipt lesson={lesson} onAgain={show} />}

      {view !== "receipt" && view !== "brief" && practised && (
        <div className="border-t pt-4">
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => lesson.completedAt ? show("receipt") : void finish()}>
            {lesson.completedAt ? "Back to your results" : "Finish here for today"}
          </Button>
        </div>
      )}
    </div>
  );
}
