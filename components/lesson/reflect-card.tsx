"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { authedFetch } from "@/lib/authed-fetch";
import type { LessonSummary, ReflectionOutcome } from "@/lib/lesson";

const OUTCOMES: Array<{ value: ReflectionOutcome; label: string }> = [
  { value: "well", label: "It went well" },
  { value: "mixed", label: "Partly" },
  { value: "hard", label: "It was hard" }
];

/** Asks how the real situation went, once its date has passed. */
export function ReflectCard({ lesson, onSaved }: { lesson: LessonSummary; onSaved: (outcome: ReflectionOutcome, note: string) => void }) {
  const [outcome, setOutcome] = useState<ReflectionOutcome | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (!outcome) return;
    setSaving(true);
    setError("");
    try {
      const response = await authedFetch(`/api/lessons/${lesson.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reflect", outcome, note })
      });
      if (!response.ok) throw new Error();
      onSaved(outcome, note);
    } catch {
      setError("That did not save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardContent className="space-y-3 p-5">
        <h2 className="font-semibold">How did it go? {lesson.title}</h2>
        <div className="flex flex-wrap gap-2">
          {OUTCOMES.map((item) => (
            <Button key={item.value} type="button" size="sm" variant={outcome === item.value ? "default" : "outline"} aria-pressed={outcome === item.value} onClick={() => setOutcome(item.value)}>
              {item.label}
            </Button>
          ))}
        </div>
        {outcome && (
          <>
            <Textarea
              aria-label="What happened"
              value={note}
              maxLength={500}
              onChange={(event) => setNote(event.target.value)}
              placeholder={outcome === "well" ? "Anything you want to remember? (optional)" : "What did you get stuck on? (optional)"}
            />
            <Button size="sm" disabled={saving} onClick={() => void save()}>{saving && <Loader2 className="animate-spin" />}Save</Button>
          </>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}
