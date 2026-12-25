"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, BookOpen, CalendarDays, CheckCircle2, ChevronRight, Clock, Compass, Flame, Headphones, Loader2, MessageCircle, Target, Type } from "lucide-react";
import { ReflectCard } from "@/components/lesson/reflect-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { authedFetch } from "@/lib/authed-fetch";
import { LESSON_STEPS } from "@/lib/lesson";
import type { LearningPlanItem } from "@/lib/types";
import { countdown, useLessons } from "@/lib/use-lessons";

const GREETINGS = [
  { zh: "早上好", pinyin: "Zǎoshang hǎo", en: "Good morning" },
  { zh: "下午好", pinyin: "Xiàwǔ hǎo", en: "Good afternoon" },
  { zh: "晚上好", pinyin: "Wǎnshang hǎo", en: "Good evening" }
];

type Stats = {
  streakDays: number;
  dueCards: number;
  minutesPerDay: number;
};

type Continuity = {
  sessionDate: string;
  when: string;
  summary: string | null;
  mode: string;
  toneFocus?: string;
} | null;

export default function HomePage() {
  const [showNudge, setShowNudge] = useState(false);
  const [greetingIdx, setGreetingIdx] = useState(0);
  const [stats, setStats] = useState<Stats | null>(null);
  const [continuity, setContinuity] = useState<Continuity>(undefined as unknown as Continuity);
  const [todayPlan, setTodayPlan] = useState<LearningPlanItem | null | undefined>(undefined);

  useEffect(() => {
    const hour = new Date().getHours();
    const today = new Date().toISOString().slice(0, 10);
    const lastSessionDate = localStorage.getItem("lastSessionDate");
    setShowNudge(hour >= 18 && lastSessionDate !== today);
    if (hour < 12) setGreetingIdx(0);
    else if (hour < 17) setGreetingIdx(1);
    else setGreetingIdx(2);
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const [summaryRes, profileRes, continuityRes] = await Promise.all([
          authedFetch("/api/progress/summary"),
          authedFetch("/api/profile"),
          authedFetch("/api/progress/continuity")
        ]);

        const summaryData = summaryRes.ok ? await summaryRes.json() : null;
        const profileData = profileRes.ok ? await profileRes.json() : null;
        const continuityData = continuityRes.ok ? await continuityRes.json() : null;

        setStats({
          streakDays: summaryData?.summary?.streakDays ?? 0,
          dueCards: summaryData?.summary?.dueCards ?? 0,
          minutesPerDay: profileData?.profile?.minutesPerDay ?? 10
        });

        setContinuity(continuityData?.continuity ?? null);
      } catch {
        setContinuity(null);
      }
    })();
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const response = await authedFetch("/api/plan");
        if (!response.ok) {
          setTodayPlan(null);
          return;
        }
        const data = await response.json() as { today: LearningPlanItem | null };
        setTodayPlan(data.today ?? null);
      } catch {
        setTodayPlan(null);
      }
    })();
  }, []);

  const { overview, starting, error: lessonError, start, reload } = useLessons();
  const daily = overview?.daily ?? null;
  // A ready-made lesson stands in when the planned one cannot be written, so do not promise the plan's.
  const focus = (daily ? !daily.topicId : overview?.customAvailable) ? todayPlan : null;
  // Soonest first. The store lists newest first.
  const upcoming = overview?.situations
    .filter((lesson) => (lesson.daysUntil ?? -1) >= 0)
    .sort((a, b) => a.daysUntil! - b.daysUntil!)[0];
  const waiting = overview?.situations.find((lesson) => (lesson.daysUntil ?? 0) < 0 && !lesson.reflected);

  const greeting = GREETINGS[greetingIdx];
  const continuityLoaded = continuity !== (undefined as unknown as Continuity);

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Hero greeting */}
      <div className="space-y-2">
        <h1 className="text-4xl font-bold tracking-tight">
          <span className="hanzi">{greeting.zh}</span>
        </h1>
        <p className="text-muted-foreground">
          <span className="font-medium text-foreground">{greeting.pinyin}</span>
          {", "}
          {greeting.en.toLowerCase()}.
        </p>
      </div>

      {/* Today's lesson */}
      <Card className="border-foreground/15">
        <CardContent className="space-y-4 p-5">
          {todayPlan === undefined || (!overview && !lessonError) ? (
            <div className="animate-pulse space-y-2">
              <div className="h-3 w-24 rounded bg-muted" />
              <div className="h-5 w-64 max-w-full rounded bg-muted" />
              <div className="h-4 w-full rounded bg-muted" />
            </div>
          ) : (
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <CalendarDays className="h-4 w-4" />
                  <span>Today’s lesson{todayPlan ? `, day ${todayPlan.day} of your week` : ""}</span>
                  {daily?.completed && <Badge variant="jade" className="gap-1 text-xs"><CheckCircle2 className="h-3 w-3" />Done</Badge>}
                </div>
                <h2 className="text-lg font-semibold leading-tight">{daily?.title ?? focus?.title ?? "Practise a real situation"}</h2>
                {focus && (
                  <p className="flex items-start gap-2 text-sm">
                    <Target className="mt-0.5 h-4 w-4 shrink-0 text-jade" />
                    <span>{focus.canDo}</span>
                  </p>
                )}
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {daily && !daily.completed && daily.stepsDone > 0
                    ? `${daily.stepsDone} of ${LESSON_STEPS.length} steps done. Pick up where you stopped.`
                    : "Listen, speak, read and write, then rehearse the conversation."}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
                {daily ? (
                  <Button asChild>
                    <Link href={`/lesson/${daily.id}`}>{daily.completed ? "See your results" : daily.stepsDone ? "Carry on" : "Start"}<ArrowRight /></Link>
                  </Button>
                ) : (
                  <Button disabled={Boolean(starting)} onClick={() => void start("today")}>
                    {starting === "today" ? <Loader2 className="animate-spin" /> : <ArrowRight />}
                    {starting === "today" ? "Getting it ready…" : "Start"}
                  </Button>
                )}
                <Link href="/plan" className="inline-flex min-h-9 items-center text-sm text-muted-foreground hover:text-foreground">{todayPlan ? "See the whole week" : "Plan my week"}</Link>
              </div>
            </div>
          )}
          {lessonError && <p role="alert" className="text-sm text-destructive">{lessonError}</p>}
        </CardContent>
      </Card>

      {waiting && <ReflectCard lesson={waiting} onSaved={() => void reload()} />}

      {/* Real situations */}
      <Card>
        <CardContent className="p-0">
          <Link href={upcoming ? `/lesson/${upcoming.id}` : "/prepare"} className="flex items-center gap-4 p-5">
            <Compass className="h-5 w-5 shrink-0 text-crimson" />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{upcoming ? `${upcoming.title}, ${countdown(upcoming.daysUntil!)}` : "Got something coming up?"}</span>
              <span className="block text-sm text-muted-foreground">
                {upcoming
                  ? upcoming.completed ? "Rehearse it once more before the day." : `${upcoming.stepsDone} of ${LESSON_STEPS.length} steps done.`
                  : "Prepare for a real conversation: a doctor, a dinner, an interview."}
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          </Link>
        </CardContent>
      </Card>

      {/* Quick action cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="group hover:border-foreground/20 hover:shadow-md transition-all duration-200 cursor-pointer">
          <CardContent className="p-0">
            <Link href="/chat" className="flex items-start gap-4 p-6">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-foreground/5 group-hover:bg-foreground/10 transition-colors">
                <MessageCircle className="h-5 w-5 text-foreground/70" />
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center gap-1.5">
                  <h2 className="font-semibold text-foreground">Chat</h2>
                  <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
                </div>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Ask anything, or just talk with your coach.
                </p>
              </div>
            </Link>
          </CardContent>
        </Card>

        <Card className="group hover:border-foreground/20 hover:shadow-md transition-all duration-200 cursor-pointer">
          <CardContent className="p-0">
            <Link href="/review" className="flex items-start gap-4 p-6">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-jade/10 group-hover:bg-jade/20 transition-colors">
                <BookOpen className="h-5 w-5 text-jade" />
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center gap-1.5">
                  <h2 className="font-semibold text-foreground">Review</h2>
                  <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
                </div>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Words you’ve met and mistakes to fix, by ear, voice, eye and hand.
                </p>
                <Badge variant="secondary" className="text-xs">{stats?.dueCards ? `${stats.dueCards} due` : "~2 min"}</Badge>
              </div>
            </Link>
          </CardContent>
        </Card>

        <Card className="group hover:border-foreground/20 hover:shadow-md transition-all duration-200 cursor-pointer">
          <CardContent className="p-0">
            <Link href="/tone-practice" className="flex items-start gap-4 p-6">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-crimson/10 group-hover:bg-crimson/20 transition-colors">
                <Headphones className="h-5 w-5 text-crimson" />
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center gap-1.5">
                  <h2 className="font-semibold text-foreground">Tones</h2>
                  <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
                </div>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Hear the difference, then say them and see your pitch.
                </p>
                <Badge variant="secondary" className="text-xs">~3 min</Badge>
              </div>
            </Link>
          </CardContent>
        </Card>
      </div>

      {/* Not in the mobile bar, so link it here */}
      <Link href="/characters" className="flex min-h-11 items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <Type className="h-4 w-4" />Look up a character<ChevronRight className="h-4 w-4" />
      </Link>

      {/* Stats row */}
      <div className="grid grid-cols-3 gap-3">
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <Flame className="h-5 w-5 text-orange-500 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">Streak</p>
              <p className="text-lg font-semibold">
                {stats ? (stats.streakDays > 0 ? `${stats.streakDays}d` : "0d") : "—"}
              </p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <Clock className="h-5 w-5 text-muted-foreground shrink-0" />
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">Goal</p>
              <p className="text-lg font-semibold">{stats ? `${stats.minutesPerDay}m` : "—"}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <BookOpen className="h-5 w-5 text-jade shrink-0" />
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">Due</p>
              <p className="text-lg font-semibold">
                {stats ? (stats.dueCards > 0 ? String(stats.dueCards) : "0") : "—"}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Evening nudge */}
      {showNudge && (
        <Card className="border-orange-200 bg-orange-50 dark:border-orange-900/50 dark:bg-orange-950/20">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base text-orange-800 dark:text-orange-400">
              <Flame className="h-4 w-4" />
              Protect your streak tonight
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-orange-700/80 dark:text-orange-300/70">
              You haven&apos;t practiced today yet. Even 2 minutes keeps your streak alive.
            </p>
            <Button
              variant="outline"
              size="sm"
              asChild
              className="border-orange-300 text-orange-800 hover:bg-orange-100 dark:border-orange-800 dark:text-orange-400 dark:hover:bg-orange-950/30"
            >
              <Link href="/review">
                <BookOpen className="h-4 w-4" />
                Do quick practice now
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Continuity preview */}
      {continuityLoaded && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">
              Continuity Preview
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {continuity ? (
              <>
                <p className="text-sm text-foreground leading-relaxed">
                  {continuity.when === "today"
                    ? "You already had a session today."
                    : continuity.when === "yesterday"
                    ? "Yesterday's session is ready to build on."
                    : `Your last session was on ${continuity.sessionDate}.`}
                  {continuity.summary ? ` ${continuity.summary}` : " Start a new session to continue your learning journey."}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Badge variant="secondary">{continuity.mode === "quick" ? "Quick practice" : continuity.mode === "ask" ? "Ask mode" : "Daily session"}</Badge>
                  {continuity.toneFocus && (
                    <Badge variant="outline" className="gap-1">
                      <Headphones className="h-3 w-3" />
                      {continuity.toneFocus}
                    </Badge>
                  )}
                </div>
              </>
            ) : (
              <p className="text-sm text-muted-foreground leading-relaxed">
                No previous sessions yet. Start your first daily session to begin your Mandarin journey!
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
