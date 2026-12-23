"use client";

import { useState } from "react";
import { Loader2, Mic, Send, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { isSubmitKey } from "@/lib/keyboard";
import { useSpeechRecognition } from "@/lib/use-speech-recognition";

/**
 * One answer, any way in: speak it, use a Chinese keyboard, or type pinyin. With `reviewSpeech`
 * the transcript lands in the box to check first; otherwise it is submitted as heard.
 */
export function AnswerBox({ label, placeholder, busy, submitLabel, initial = "", reviewSpeech = false, keepText = false, onAnswer }: {
  label: string;
  placeholder: string;
  busy: boolean;
  submitLabel: string;
  initial?: string;
  reviewSpeech?: boolean;
  /** Leave the answer in the box after submitting, so it can be improved. */
  keepText?: boolean;
  /** Resolve false to keep what the learner typed. */
  onAnswer: (text: string, spoken: boolean) => Promise<boolean>;
}) {
  const [text, setText] = useState(initial);

  async function submit(answer: string, spoken: boolean) {
    const trimmed = answer.trim();
    if (!trimmed || busy) return;
    if (await onAnswer(trimmed, spoken) && !keepText) setText("");
  }

  const speech = useSpeechRecognition((transcript) => {
    setText(transcript);
    if (!reviewSpeech) void submit(transcript, true);
  });

  return (
    <div className="space-y-2">
      <div className="flex items-end gap-2">
        {speech.supported && (
          <Button
            type="button"
            size="icon"
            variant={speech.listening ? "crimson" : "outline"}
            className="h-11 w-11 shrink-0"
            aria-label={speech.listening ? "Stop listening" : "Answer by speaking"}
            aria-pressed={speech.listening}
            disabled={busy}
            onClick={speech.listening ? speech.stop : speech.start}
          >
            {speech.listening ? <Square /> : <Mic />}
          </Button>
        )}
        <Textarea
          aria-label={label}
          lang="zh-CN"
          value={text}
          rows={1}
          maxLength={300}
          className="min-h-11 flex-1 resize-none"
          placeholder={speech.listening ? "Listening… speak now" : placeholder}
          onChange={(event) => { setText(event.target.value); speech.clearError(); }}
          onKeyDown={(event) => {
            if (!isSubmitKey(event)) return;
            event.preventDefault();
            void submit(text, false);
          }}
        />
        <Button type="button" className="h-11 shrink-0" disabled={busy || !text.trim()} onClick={() => void submit(text, false)}>
          {busy ? <Loader2 className="animate-spin" /> : <Send />}
          <span className="sr-only sm:not-sr-only">{submitLabel}</span>
        </Button>
      </div>
      {speech.error
        ? <p role="alert" className="text-sm text-destructive">{speech.error} You can type your answer instead.</p>
        : speech.supported === false && <p className="text-xs text-muted-foreground">This browser has no speech input. Type characters or pinyin, or use your keyboard’s microphone key.</p>}
    </div>
  );
}
