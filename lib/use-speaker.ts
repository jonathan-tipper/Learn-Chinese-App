"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { loadSpeechAudio } from "@/lib/speech-audio";

const NORMAL = 1;
const SLOW = 0.7;
const MAX_CACHED = 60;

/** Audio already fetched on this page, so replaying a line is instant and never paid for twice. */
const cache = new Map<string, Promise<HTMLAudioElement>>();

function load(text: string, speed: number) {
  const key = `${speed}:${text}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const audio = loadSpeechAudio({ text, lang: "zh", speed });
  cache.set(key, audio);
  audio.catch(() => cache.delete(key));
  if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value!);
  return audio;
}

/** The coach's recording of a line, for comparing with the learner's. */
export async function coachRecording(text: string): Promise<ArrayBuffer> {
  const element = await load(text, NORMAL);
  return (await fetch(element.src)).arrayBuffer();
}

/** Clear voices that ship with macOS, iOS, Windows, Chrome and Edge. Many others are novelty voices. */
const GOOD_VOICES = /Tingting|Ting-Ting|Google|Natural|Xiaoxiao|Yaoyao|Huihui|Lili/i;

function chineseVoice() {
  const voices = (window.speechSynthesis?.getVoices() ?? []).filter((voice) => /^(zh|cmn)/i.test(voice.lang) && !/HK|yue/i.test(voice.lang));
  const mainland = voices.filter((voice) => /CN|Hans/i.test(voice.lang));
  return mainland.find((voice) => GOOD_VOICES.test(voice.name)) ?? mainland[0] ?? voices[0];
}

/** The device's own Chinese voice, for when generated speech is unavailable. */
function speakOnDevice(text: string, speed: number) {
  return new Promise<void>((resolve, reject) => {
    const voice = typeof window !== "undefined" && "speechSynthesis" in window ? chineseVoice() : undefined;
    if (!voice) return reject(new Error("No Chinese voice on this device"));
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = speed;
    utterance.onend = () => resolve();
    utterance.onerror = (event) => event.error === "canceled" || event.error === "interrupted" ? resolve() : reject(new Error(event.error));
    window.speechSynthesis.speak(utterance);
  });
}

/** Plays one line at a time. `playing` holds the text being loaded or spoken. */
export function useSpeaker() {
  const [playing, setPlaying] = useState<string | null>(null);
  const [problem, setProblem] = useState<"blocked" | "unavailable" | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const request = useRef(0);

  const stop = useCallback(() => {
    request.current++;
    audio.current?.pause();
    audio.current = null;
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
    setPlaying(null);
  }, []);

  useEffect(() => {
    // Some browsers only fill the voice list after it is first asked for.
    window.speechSynthesis?.getVoices();
    return stop;
  }, [stop]);

  /** Resolves true once the line has played, false if it could not or was interrupted. */
  const play = useCallback(async (text: string, options: { slow?: boolean } = {}) => {
    stop();
    const id = ++request.current;
    const current = () => request.current === id;
    const speed = options.slow ? SLOW : NORMAL;
    setPlaying(text);
    setProblem(null);
    try {
      try {
        const element = await load(text, speed);
        if (!current()) return false;
        audio.current = element;
        element.currentTime = 0;
        const ended = new Promise<void>((resolve, reject) => {
          element.onended = () => resolve();
          element.onpause = () => resolve();
          element.onerror = () => reject(new Error("Playback failed"));
        });
        await element.play();
        await ended;
      } catch (error) {
        if (!current()) return false;
        // Autoplay was blocked. The audio is loaded, so pressing play again works at once.
        if (error instanceof DOMException && error.name === "NotAllowedError") {
          setProblem("blocked");
          return false;
        }
        await speakOnDevice(text, speed);
      }
      return current();
    } catch {
      if (current()) setProblem("unavailable");
      return false;
    } finally {
      if (current()) setPlaying(null);
    }
  }, [stop]);

  return { playing, problem, play, stop };
}

export type Speaker = ReturnType<typeof useSpeaker>;
