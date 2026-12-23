"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type ResultEvent = { results?: ArrayLike<ArrayLike<{ transcript?: string }>> };
type ErrorEvent = Event & { error?: string };
type Recognition = {
  lang: string;
  continuous?: boolean;
  interimResults?: boolean;
  maxAlternatives?: number;
  onresult: ((event: ResultEvent) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onend: (() => void) | null;
  onnomatch?: (() => void) | null;
  start: () => void;
  stop?: () => void;
  abort?: () => void;
};
type RecognitionWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

function errorMessage(code: string | undefined): string {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone access was blocked. Allow microphone access and try again.";
    case "no-speech":
      return "No speech was detected. Try again in a quieter spot.";
    case "audio-capture":
      return "No microphone was detected. Check your microphone input and try again.";
    case "network":
      return "Speech recognition could not reach the browser speech service. Check your connection or VPN and try again.";
    case "language-not-supported":
      return "Mandarin speech recognition is not available in this browser. Try Chrome, Edge, or Safari.";
    default:
      return "Speech input stopped before anything was captured. Try again.";
  }
}

/** Mandarin speech input through the browser. `supported` is null until the browser is checked. */
export function useSpeechRecognition(onTranscript: (transcript: string) => void) {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");
  const active = useRef<Recognition | null>(null);
  const deliver = useRef(onTranscript);
  useEffect(() => { deliver.current = onTranscript; });

  useEffect(() => {
    const browser = window as RecognitionWindow;
    setSupported(Boolean(browser.SpeechRecognition ?? browser.webkitSpeechRecognition));
    return () => {
      const recognition = active.current;
      active.current = null;
      recognition?.abort?.();
    };
  }, []);

  const stop = useCallback(() => {
    active.current?.stop?.();
    setListening(false);
  }, []);

  /** Stop without delivering what was heard. */
  const cancel = useCallback(() => {
    const recognition = active.current;
    active.current = null;
    recognition?.abort?.();
    setListening(false);
  }, []);

  const start = useCallback(() => {
    const browser = window as RecognitionWindow;
    const Constructor = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Constructor) {
      setError("Speech input is unavailable in this browser. Try Chrome, Edge, or Safari with microphone access enabled.");
      return;
    }
    active.current?.abort?.();

    const recognition = new Constructor();
    recognition.lang = "zh-CN";
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    // A result from an attempt that was replaced or left behind must not be scored.
    const current = () => active.current === recognition;
    recognition.onresult = (event) => {
      if (!current()) return;
      const transcript = event.results?.[0]?.[0]?.transcript?.trim() ?? "";
      setListening(false);
      if (transcript) deliver.current(transcript);
      else setError("No speech was captured. Try again in a quieter spot.");
    };
    recognition.onerror = (event) => {
      if (!current()) return;
      setListening(false);
      if (event.error !== "aborted") setError(errorMessage(event.error));
    };
    recognition.onnomatch = () => {
      if (!current()) return;
      setListening(false);
      setError("No Mandarin phrase was recognized. Try speaking a little more slowly.");
    };
    recognition.onend = () => {
      if (!current()) return;
      active.current = null;
      setListening(false);
    };

    active.current = recognition;
    setError("");
    try {
      recognition.start();
      setListening(true);
    } catch {
      active.current = null;
      setListening(false);
      setError("Speech input could not start. Check microphone permissions and try again.");
    }
  }, []);

  return { supported, listening, error, start, stop, cancel, clearError: useCallback(() => setError(""), []) };
}
