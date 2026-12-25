"use client";

import Link from "next/link";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, Loader2, RefreshCw, Shuffle, Target } from "lucide-react";
import { ReviewCard } from "@/components/review/review-card";
import { SayLine } from "@/components/say-line";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { authedFetch } from "@/lib/authed-fetch";
import type { Line } from "@/lib/lesson";
import type { ReviewItem } from "@/lib/review";
import { drainQueue, enqueueGrade } from "@/lib/srs-queue";
import { getBrowserAccessToken } from "@/lib/suite-auth";
import type { SrsGrade } from "@/lib/types";
import { type Speaker, useSpeaker } from "@/lib/use-speaker";
import { cn } from "@/lib/utils";

const ROUND = 10;

type Queued = ReviewItem & {
  /** A second go at a card already graded this round. It is practice and does not change the schedule. */
  again?: boolean;
};
type Pool = "due" | "mistakes";

/** One practice session for the whole visit, opened by the first answer. */
function usePracticeSession() {
  const session = useRef<Promise<string | null> | null>(null);

  const open = useCallback(() => {
    session.current ??= authedFetch("/api/session/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "quick" })
    }).then(async (response) => {
      if (!response.ok) throw new Error("Could not start a session");
      return (await response.json() as { sessionId: string }).sessionId;
    }).catch(() => {
      session.current = null;
      return null;
    });
    return session.current;
  }, []);

  const close = useCallback(async (summary: string) => {
    const id = await session.current;
    session.current = null;
    if (!id) return;
    // The server works the duration out from what was done. A session left open is closed later.
    await authedFetch("/api/session/end", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: id, durationSec: 60, summary })
    }).catch(() => undefined);
  }, []);

  return { open, close };
}

function Cards({ speaker, session }: { speaker: Speaker; session: ReturnType<typeof usePracticeSession> }) {
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [pool, setPool] = useState<Pool>("due");
  const [queue, setQueue] = useState<Queued[]>([]);
  const [total, setTotal] = useState(0);
  const [done, setDone] = useState(0);
  const [counts, setCounts] = useState({ due: 0, mistakes: 0 });
  const [notice, setNotice] = useState("");
  /** Goes up with every grade, so each card starts fresh, even the same one twice. */
  const [turn, setTurn] = useState(0);
  const heading = useRef<HTMLElement | null>(null);
  const saving = useRef(new Set<Promise<void>>());
  const current = queue[0];

  // Take keyboard and screen reader users to the next card, or to the result.
  useEffect(() => { if (turn) heading.current?.focus(); }, [turn]);

  const load = useCallback(async (from: Pool) => {
    setState("loading");
    setNotice("");
    // A grade still on its way would make that card look due.
    await Promise.all(saving.current);
    try {
      const response = await authedFetch(`/api/srs/next?limit=${ROUND}${from === "mistakes" ? "&only=mistakes" : ""}`);
      if (!response.ok) throw new Error("Could not load cards");
      const data = await response.json() as { items: ReviewItem[]; due: number; mistakes: number };
      setPool(from);
      setQueue(data.items);
      setTotal(data.items.length);
      setDone(0);
      setCounts({ due: data.due, mistakes: data.mistakes });
      setState("ready");
    } catch {
      setState("failed");
    }
  }, []);

  useEffect(() => {
    /** Send grades saved offline first, so those cards are not offered again. */
    async function sync() {
      const token = navigator.onLine ? await getBrowserAccessToken().catch(() => null) : null;
      const sent = token ? await drainQueue(token).catch(() => 0) : 0;
      if (sent > 0) setNotice(`Sent ${sent} ${sent === 1 ? "review" : "reviews"} saved while you were offline.`);
    }
    void sync().then(() => load("due"));
    window.addEventListener("online", sync);
    return () => window.removeEventListener("online", sync);
  }, [load]);

  const { open: openSession } = session;
  const send = useCallback(async (cardId: string, value: SrsGrade) => {
    const body = { cardId, grade: value };
    try {
      const sessionId = await openSession();
      const response = await authedFetch("/api/srs/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, ...(sessionId ? { sessionId } : {}) })
      });
      if (!response.ok) setNotice("That grade was not saved, so the card will come round again.");
    } catch {
      const signedIn = await getBrowserAccessToken().catch(() => null);
      if (signedIn) await enqueueGrade(body);
      setNotice(signedIn ? "You’re offline. Your grade is saved here and will be sent when you’re back online." : "You’re offline, so that grade was not saved.");
    }
  }, [openSession]);

  const grade = useCallback(async (value: SrsGrade) => {
    if (!current) return;
    speaker.stop();
    const rest = queue.slice(1);
    const next = value === "again" ? [...rest, { ...current, again: true }] : rest;
    setQueue(next);
    if (!current.again) setDone((count) => count + 1);
    setNotice("");
    setTurn((count) => count + 1);
    const save = current.again || current.early ? Promise.resolve() : send(current.id, value).catch(() => setNotice("That grade was not saved, so the card will come round again."));
    saving.current.add(save);
    await save;
    saving.current.delete(save);
    if (next.length) return;
    await Promise.all(saving.current);
    await session.close(pool === "mistakes" ? `Practised past mistakes: ${total}` : `Reviewed cards: ${total}`);
  }, [current, pool, queue, send, session, speaker, total]);

  if (state === "loading") return <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading your cards…</p>;
  if (state === "failed") {
    return (
      <div className="space-y-3">
        <p role="alert" className="text-sm">Your cards could not be loaded. Check your connection and that you’re signed in.</p>
        <Button variant="outline" onClick={() => void load(pool)}><RefreshCw />Try again</Button>
      </div>
    );
  }

  const more = pool === "due" ? Math.max(0, counts.due - total) : 0;
  return (
    <div className="space-y-5">
      <p role="status" className={cn("text-sm text-muted-foreground", !notice && "sr-only")}>{notice}</p>
      {current ? (
        <>
          <div className="space-y-2">
            <p ref={heading as RefObject<HTMLParagraphElement | null>} tabIndex={-1} className="text-sm text-muted-foreground focus:outline-none">
              {current.again ? "Once more, for practice" : `${pool === "mistakes" ? "Mistake" : "Card"} ${done + 1} of ${total}${current.early ? ". Extra practice, not due yet" : ""}`}
            </p>
            <Progress value={(done / total) * 100} className="h-1.5" aria-label="Cards done" />
          </div>
          <ReviewCard key={turn} item={current} speaker={speaker} getSessionId={session.open} onGrade={grade} />
        </>
      ) : (
        <Card>
          <CardContent className="space-y-4 p-6">
            <div className="flex gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-jade" />
              <div className="space-y-1">
                <h2 ref={heading as RefObject<HTMLHeadingElement | null>} tabIndex={-1} className="font-semibold focus:outline-none">{total ? `${total} ${total === 1 ? "card" : "cards"} done` : "Nothing is due"}</h2>
                <p className="text-sm text-muted-foreground">
                  {more ? `${more} more ${more === 1 ? "is" : "are"} due today.` : total ? "Each one comes back when you’re about to forget it." : "Lessons and Chat add cards here for you to review."}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {more > 0 && <Button onClick={() => void load("due")}>Keep going<ArrowRight /></Button>}
              {pool === "due" && counts.mistakes > 0 && <Button variant={more ? "outline" : "default"} onClick={() => void load("mistakes")}><Target />Fix your mistakes ({counts.mistakes})</Button>}
              <Button variant="outline" asChild><Link href="/">Today’s lesson</Link></Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

type Prompt = { hanzi: string; source: "plan" | "vocab" | "fallback"; line: Line };

function Phrases({ speaker, session }: { speaker: Speaker; session: ReturnType<typeof usePracticeSession> }) {
  const [prompts, setPrompts] = useState<Prompt[]>([]);
  const [index, setIndex] = useState(0);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const prompt = prompts[index];

  const load = useCallback(async (refresh = false) => {
    setState("loading");
    try {
      const response = await authedFetch(`/api/speaking/prompts${refresh ? "?refresh=1" : ""}`);
      if (!response.ok) throw new Error("No phrases");
      setPrompts((await response.json() as { prompts: Prompt[] }).prompts);
      setIndex(0);
      setState("ready");
    } catch {
      setState("failed");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  if (state === "loading") return <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Finding phrases for you…</p>;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {prompt ? `${index + 1} of ${prompts.length}. ${prompt.source === "plan" ? "From today’s plan." : prompt.source === "vocab" ? "Built from words you’ve met." : "Everyday phrases."}` : ""}
        </p>
        <Button variant="ghost" size="sm" onClick={() => void load(true)}><Shuffle />New phrases</Button>
      </div>
      {state === "failed" && <p role="alert" className="text-sm">New phrases are unavailable right now. Try again in a moment.</p>}
      {prompt && (
        <SayLine key={`${prompt.hanzi}-${index}`} line={prompt.line} pinyin speaker={speaker} shown getSessionId={session.open}>
          {({ answered, checking }) => prompts.length > 1 && (
            <Button variant={answered ? "default" : "ghost"} disabled={checking} onClick={() => { speaker.stop(); setIndex((index + 1) % prompts.length); }}>Next phrase<ArrowRight /></Button>
          )}
        </SayLine>
      )}
    </div>
  );
}

export default function ReviewPage() {
  const speaker = useSpeaker();
  const session = usePracticeSession();
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">Review</h1>
        <p className="text-sm text-muted-foreground">Words and phrases you’ve met, plus what you got wrong. The voice is AI-generated.</p>
      </div>
      <Tabs defaultValue="cards" onValueChange={speaker.stop}>
        <TabsList>
          <TabsTrigger value="cards">Cards</TabsTrigger>
          <TabsTrigger value="phrases">Speaking</TabsTrigger>
        </TabsList>
        <TabsContent value="cards" className="pt-4"><Cards speaker={speaker} session={session} /></TabsContent>
        <TabsContent value="phrases" className="pt-4"><Phrases speaker={speaker} session={session} /></TabsContent>
      </Tabs>
    </div>
  );
}
