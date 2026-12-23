"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Send } from "lucide-react";
import { MicButton } from "@/components/mic-button";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { isSubmitKey } from "@/lib/keyboard";
import { type Take, useVoiceInput } from "@/lib/use-voice-input";

/**
 * One answer, any way in: speak it, use a Chinese keyboard, or type pinyin. With `reviewSpeech`
 * the transcript lands in the box to check first; otherwise it is submitted as heard.
 */
export function AnswerBox({ label, placeholder, busy, submitLabel, initial = "", reviewSpeech = false, keepText = false, listenKey = 0, lessonId, onListen, onAnswer }: {
  label: string;
  placeholder: string;
  busy: boolean;
  submitLabel: string;
  initial?: string;
  reviewSpeech?: boolean;
  /** Leave the answer in the box after submitting, so it can be improved. */
  keepText?: boolean;
  /** Starts listening each time it goes up, for hands-free conversation. */
  listenKey?: number;
  /** Helps recognition expect this lesson’s words. Leave out when testing a set phrase. */
  lessonId?: string;
  /** Runs before the microphone opens. */
  onListen?: () => void;
  /** Resolve false to keep what the learner typed. `take` is set when they spoke. */
  onAnswer: (text: string, take?: Take) => Promise<boolean>;
}) {
  const [text, setText] = useState(initial);

  async function submit(answer: string, take?: Take) {
    const trimmed = answer.trim();
    if (!trimmed || busy) return;
    if (await onAnswer(trimmed, take) && !keepText) setText("");
  }

  const voice = useVoiceInput((transcript, take) => {
    setText(transcript);
    if (!reviewSpeech) void submit(transcript, take);
  }, { lessonId });

  /** Typing instead must not leave the microphone open to hear the reply. */
  function submitTyped() {
    voice.cancel();
    void submit(text);
  }

  const listened = useRef(listenKey);
  const { start, supported } = voice;
  useEffect(() => {
    if (listenKey === listened.current || !supported) return;
    listened.current = listenKey;
    start();
  }, [listenKey, start, supported]);

  return (
    <div className="space-y-2">
      <div className="flex items-end gap-2">
        {voice.supported && <MicButton voice={voice} label="Answer by speaking" size="icon" className="h-11 w-11" disabled={busy} onStart={onListen} />}
        <Textarea
          aria-label={label}
          lang="zh-CN"
          value={text}
          rows={1}
          maxLength={300}
          className="min-h-11 flex-1 resize-none"
          placeholder={voice.listening ? "Listening… speak now" : voice.working ? "Working out what you said…" : placeholder}
          onChange={(event) => { setText(event.target.value); voice.clearError(); }}
          onKeyDown={(event) => {
            if (!isSubmitKey(event)) return;
            event.preventDefault();
            submitTyped();
          }}
        />
        <Button type="button" className="h-11 shrink-0" disabled={busy || !text.trim()} onClick={submitTyped}>
          {busy ? <Loader2 className="animate-spin" /> : <Send />}
          <span className="sr-only sm:not-sr-only">{submitLabel}</span>
        </Button>
      </div>
      {voice.error
        ? <p role="alert" className="text-sm text-destructive">{voice.error} You can type your answer instead.</p>
        : voice.supported === false && <p className="text-xs text-muted-foreground">This browser has no speech input. Type characters or pinyin, or use your keyboard’s microphone key.</p>}
    </div>
  );
}
