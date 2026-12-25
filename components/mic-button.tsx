"use client";

import { Loader2, Mic, Square } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import type { useVoiceInput } from "@/lib/use-voice-input";
import { cn } from "@/lib/utils";

/** Tap to speak. It stops by itself after a pause, or on a second tap. */
export function MicButton({ voice, label, disabled, onStart, className, children, ...props }: {
  voice: ReturnType<typeof useVoiceInput>;
  label: string;
  /** Runs before recording starts, for example to stop the coach talking. */
  onStart?: () => void;
} & Omit<ButtonProps, "onClick">) {
  return (
    <Button
      type="button"
      variant={voice.listening ? "crimson" : "outline"}
      className={cn("shrink-0", className)}
      aria-label={children ? undefined : voice.listening ? "Stop listening" : voice.working ? "Checking what you said" : label}
      aria-pressed={voice.listening}
      disabled={voice.working || (disabled && !voice.listening)}
      onClick={() => {
        if (voice.listening) return voice.stop();
        onStart?.();
        voice.start();
      }}
      {...props}
    >
      {voice.working ? <Loader2 className="animate-spin" /> : voice.listening ? <Square className="animate-pulse" /> : <Mic />}
      {children}
    </Button>
  );
}
