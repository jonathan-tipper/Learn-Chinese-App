"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, CheckCircle2, ChevronRight, Loader2, Trash2 } from "lucide-react";
import { ReflectCard } from "@/components/lesson/reflect-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { authedFetch } from "@/lib/authed-fetch";
import { LESSON_STEPS, type LessonSummary } from "@/lib/lesson";
import { countdown, useLessons } from "@/lib/use-lessons";

const IDEAS = [
  "I need to complain to my landlord about a leaking tap.",
  "I’m having a video interview for a marketing job.",
  "I want to chat with my neighbour, who only speaks Mandarin."
];
const MIN_REQUEST = 8;

function status(lesson: LessonSummary) {
  if (lesson.completed) return "Finished. Open it to rehearse again.";
  return lesson.stepsDone ? `${lesson.stepsDone} of ${LESSON_STEPS.length} steps done` : "Not started";
}

export default function PreparePage() {
  const { overview, starting, error, start, reload } = useLessons();
  const [request, setRequest] = useState("");
  const [lastTime, setLastTime] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState("");

  const situations = overview?.situations ?? [];
  const waiting = situations.filter((lesson) => (lesson.daysUntil ?? 0) < 0 && !lesson.reflected);
  const categories = [...new Set((overview?.topics ?? []).map((topic) => topic.category))];
  const preparing = starting === "custom";

  async function remove(id: string) {
    setDeleteError("");
    try {
      const response = await authedFetch(`/api/lessons/${id}`, { method: "DELETE" });
      if (!response.ok) throw new Error();
      setConfirming(null);
      await reload();
    } catch {
      setDeleteError("Could not delete that. Try again.");
    }
  }

  return (
    <div className="space-y-8 animate-fade-in">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">Prepare for a situation</h1>
        <p className="text-sm text-muted-foreground">Practise listening, speaking, reading and writing for something you will really do, then rehearse it.</p>
      </div>

      {error && <p role="alert" className="rounded-lg border border-destructive/50 bg-destructive/5 p-3 text-sm">{error}</p>}

      {waiting.slice(0, 1).map((lesson) => (
        <ReflectCard
          key={lesson.id}
          lesson={lesson}
          onSaved={(outcome, note) => {
            if (outcome !== "well") {
              setRequest(`${lesson.title}, again`);
              setLastTime(note);
            }
            void reload();
          }}
        />
      ))}

      <Card>
        <CardContent className="space-y-4 p-5">
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void start("custom", { request: request.trim(), ...(lastTime.trim() ? { lastTime: lastTime.trim() } : {}), ...(eventDate ? { eventDate } : {}) });
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="request">What do you want to be ready for?</Label>
              <Textarea
                id="request"
                value={request}
                maxLength={500}
                rows={3}
                disabled={preparing || overview?.customAvailable === false}
                placeholder="Who you will talk to, what you need, and what worries you"
                onChange={(event) => setRequest(event.target.value)}
              />
            </div>
            {lastTime && (
              <div className="space-y-2">
                <Label htmlFor="last-time">What went wrong last time</Label>
                <Textarea id="last-time" value={lastTime} maxLength={500} rows={2} disabled={preparing} onChange={(event) => setLastTime(event.target.value)} />
              </div>
            )}
            {overview?.customAvailable === false ? (
              <p className="text-sm text-muted-foreground">Lessons for your own situation need the AI coach, which is not set up here. The ready-made situations below all work.</p>
            ) : (
              <>
                {!request && (
                  <div className="flex flex-wrap gap-2">
                    {IDEAS.map((idea) => (
                      <button key={idea} type="button" className="min-h-9 rounded-full border px-3 py-1.5 text-left text-xs text-muted-foreground hover:bg-accent hover:text-foreground" onClick={() => setRequest(idea)}>{idea}</button>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap items-end gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="event-date">When is it? (optional)</Label>
                    <Input id="event-date" type="date" className="w-44" min={overview?.today} value={eventDate} disabled={preparing} onChange={(event) => setEventDate(event.target.value)} />
                  </div>
                  <Button type="submit" disabled={Boolean(starting) || request.trim().length < MIN_REQUEST}>
                    {preparing ? <Loader2 className="animate-spin" /> : <ArrowRight />}
                    {preparing ? "Writing your lesson…" : "Prepare me"}
                  </Button>
                </div>
                {preparing && <p role="status" className="text-sm text-muted-foreground">This usually takes about 15 seconds. Your lesson opens when it is ready.</p>}
              </>
            )}
          </form>
        </CardContent>
      </Card>

      {situations.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">Your situations</h2>
          {deleteError && <p role="alert" className="text-sm text-destructive">{deleteError}</p>}
          <Card>
            <CardContent className="divide-y p-0">
              {situations.map((lesson) => (
                <div key={lesson.id} className="flex items-center gap-2 pr-2">
                  <Link href={`/lesson/${lesson.id}`} className="flex min-w-0 flex-1 items-center gap-3 p-4 hover:bg-accent/50">
                    {lesson.completed && <CheckCircle2 aria-label="Finished" className="h-4 w-4 shrink-0 text-jade" />}
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{lesson.title}{(lesson.daysUntil ?? -1) >= 0 && <span className="text-muted-foreground">, {countdown(lesson.daysUntil!)}</span>}</span>
                      <span className="block text-xs text-muted-foreground">{status(lesson)}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </Link>
                  {confirming === lesson.id ? (
                    <span className="flex gap-1">
                      <Button size="sm" variant="destructive" onClick={() => void remove(lesson.id)}>Delete</Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirming(null)}>Keep</Button>
                    </span>
                  ) : (
                    <Button size="icon" variant="ghost" aria-label={`Delete ${lesson.title}`} onClick={() => setConfirming(lesson.id)}><Trash2 /></Button>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        </section>
      )}

      {!overview && !error && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading situations…</p>}

      {categories.map((category) => (
        <section key={category} className="space-y-3">
          <h2 className="font-semibold">{category}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {overview!.topics.filter((topic) => topic.category === category).map((topic) => (
              <button
                key={topic.id}
                type="button"
                disabled={Boolean(starting)}
                onClick={() => void start(topic.id, { topicId: topic.id })}
                className="flex items-center gap-3 rounded-xl border bg-card p-4 text-left transition-colors hover:border-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{topic.title}</span>
                  <span className="block text-sm text-muted-foreground">{topic.blurb}</span>
                </span>
                {starting === topic.id ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />}
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
