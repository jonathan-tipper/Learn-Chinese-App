"use client";

import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";

/** Multiple choice that shows the right answer once one is chosen. */
export function Options({ options, answer, chosen, onChoose }: { options: string[]; answer: number; chosen: number | null; onChoose: (index: number) => void }) {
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
