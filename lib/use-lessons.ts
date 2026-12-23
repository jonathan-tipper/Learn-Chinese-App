"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authedFetch } from "@/lib/authed-fetch";
import type { Lesson, LessonSummary, LibraryTopic } from "@/lib/lesson";

export interface LessonOverview {
  today: string;
  daily: LessonSummary | null;
  situations: LessonSummary[];
  topics: LibraryTopic[];
  customAvailable: boolean;
}

/** The learner's lessons, and starting a new one. `starting` names the one being prepared. */
export function useLessons() {
  const router = useRouter();
  const [overview, setOverview] = useState<LessonOverview | null>(null);
  const [starting, setStarting] = useState<string | null>(null);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    try {
      const response = await authedFetch("/api/lessons");
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return setError(data.error ?? "Could not load your lessons.");
      setError("");
      setOverview(data as LessonOverview);
    } catch {
      setError("Could not load your lessons. Check your connection.");
    }
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  const start = useCallback(async (name: string, body?: Record<string, unknown>) => {
    setStarting(name);
    setError("");
    try {
      const response = await authedFetch(body ? "/api/lessons" : "/api/lessons/today", {
        method: "POST",
        ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {})
      });
      const data = await response.json().catch(() => ({})) as { lesson?: Lesson; error?: string };
      if (!response.ok || !data.lesson) {
        setError(data.error ?? "Could not start that lesson. Try again.");
        setStarting(null);
        return;
      }
      // Stay busy until the lesson page replaces this one, so a second tap does nothing.
      router.push(`/lesson/${data.lesson.id}`);
    } catch {
      setError("Could not reach your coach. Check your connection and try again.");
      setStarting(null);
    }
  }, [router]);

  return { overview, starting, error, start, reload };
}

export function countdown(days: number) {
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  return days > 0 ? `in ${days} days` : "past";
}
