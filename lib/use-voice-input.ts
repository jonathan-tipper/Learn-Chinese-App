"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { authedFetch } from "@/lib/authed-fetch";
import { type PitchPoint, trackPitch } from "@/lib/pitch";
import { useSpeechRecognition } from "@/lib/use-speech-recognition";
import { MAX_SPEECH_SECONDS, SPEECH_RATE, encodeWav } from "@/lib/wav";

export interface Take {
  /** Pitch measured on this device. Empty when the browser did the listening and kept the audio. */
  pitch: PitchPoint[];
  /** The learner's own voice, kept on this page only, so they can hear themselves. */
  audio: Blob | null;
}

const CHECK_MS = 50;
const QUIET_MS = 1_200;
const NOTHING_HEARD_MS = 8_000;

const BACKUP_MS = 60_000;

/** After the server fails to transcribe, the browser's own recognition stands in until this time. */
let backupUntil = 0;

const canRecord = () => typeof MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);

/** Decode whatever this browser records and convert it to 16 kHz mono. */
export async function toSpeechSamples(context: AudioContext, data: ArrayBuffer) {
  const decoded = await context.decodeAudioData(data);
  const length = Math.min(Math.ceil(decoded.duration * SPEECH_RATE), MAX_SPEECH_SECONDS * SPEECH_RATE);
  const offline = new OfflineAudioContext(1, Math.max(1, length), SPEECH_RATE);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  return (await offline.startRendering()).getChannelData(0);
}

function microphoneError(error: unknown) {
  switch (error instanceof DOMException ? error.name : "") {
    case "NotAllowedError": return "Microphone access was blocked. Allow it in your browser settings and try again.";
    case "NotFoundError": return "No microphone was found. Connect one and try again.";
    case "NotReadableError": return "Another app is using the microphone. Close it and try again.";
    default: return "The microphone could not start. Try again.";
  }
}

/**
 * Speech input that works wherever there is a microphone. It stops by itself when the speaker does.
 * `transcribe: false` only measures pitch, so nothing leaves the device.
 */
export function useVoiceInput(onResult: (transcript: string, take: Take) => void, { transcribe = true, lessonId }: {
  transcribe?: boolean;
  /** Helps recognition expect the words of this lesson. */
  lessonId?: string;
} = {}) {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [phase, setPhase] = useState<"idle" | "listening" | "working">("idle");
  const [error, setError] = useState("");
  const attempt = useRef(0);
  const context = useRef<AudioContext | null>(null);
  const finish = useRef<(() => void) | null>(null);
  const discard = useRef<(() => void) | null>(null);
  const request = useRef<AbortController | null>(null);
  const deliver = useRef(onResult);
  useEffect(() => { deliver.current = onResult; });
  const browser = useSpeechRecognition((transcript) => deliver.current(transcript, { pitch: [], audio: null }));

  const cancel = useCallback(() => {
    attempt.current++;
    request.current?.abort();
    request.current = null;
    discard.current?.();
    discard.current = null;
    finish.current = null;
    setPhase("idle");
  }, []);

  useEffect(() => {
    setSupported(canRecord());
    return () => {
      cancel();
      void context.current?.close().catch(() => undefined);
      context.current = null;
    };
  }, [cancel]);

  const process = useCallback(async (id: number, audio: AudioContext, recording: Blob) => {
    const current = () => attempt.current === id;
    setPhase("working");
    try {
      const samples = await toSpeechSamples(audio, await recording.arrayBuffer());
      const pitch = trackPitch(samples, SPEECH_RATE);
      if (!current()) return;
      if (!transcribe) {
        setPhase("idle");
        return deliver.current("", { pitch, audio: recording });
      }
      request.current = new AbortController();
      const response = await authedFetch(`/api/speech/transcribe${lessonId ? `?lesson=${encodeURIComponent(lessonId)}` : ""}`, {
        method: "POST",
        headers: { "Content-Type": "audio/wav" },
        body: encodeWav(samples),
        signal: request.current.signal
      });
      if (!current()) return;
      if (!response.ok) {
        // Not set up, over the limit or busy: the browser may still be able to listen.
        const backup = [429, 502, 503, 504].includes(response.status) && "webkitSpeechRecognition" in window;
        if (backup) backupUntil = Date.now() + BACKUP_MS;
        setError(backup ? "That did not come through. Press the microphone and say it again." : "The coach cannot listen right now.");
        return setPhase("idle");
      }
      const { transcript } = await response.json() as { transcript: string };
      if (!current()) return;
      setPhase("idle");
      if (transcript) deliver.current(transcript, { pitch, audio: recording });
      else setError("No words came through. Try again, a little louder.");
    } catch {
      if (!current()) return;
      setPhase("idle");
      setError("That recording could not be used. Check your connection and try again.");
    }
  }, [transcribe, lessonId]);

  const start = useCallback(async () => {
    cancel();
    setError("");
    const id = attempt.current;
    if (!context.current || context.current.state === "closed") context.current = new AudioContext();
    const audio = context.current;
    // Must be asked for during the tap, before anything is awaited.
    void audio.resume();
    let stream: MediaStream;
    try {
      setPhase("listening");
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (reason) {
      if (attempt.current !== id) return;
      setPhase("idle");
      return setError(microphoneError(reason));
    }
    // Without a tap, as in hands-free, Safari only lets audio run once the microphone is open.
    if (audio.state === "suspended") await audio.resume().catch(() => undefined);
    const release = () => stream.getTracks().forEach((track) => track.stop());
    if (attempt.current !== id) return release();

    try {
      const recorder = new MediaRecorder(stream);
      const source = audio.createMediaStreamSource(stream);
      const analyser = audio.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      const frame = new Float32Array(analyser.fftSize);
      const parts: Blob[] = [];
      const began = Date.now();
      let floor = 0.01;
      let loudAt = 0;
      let loudCount = 0;

      const timer = window.setInterval(() => {
        analyser.getFloatTimeDomainData(frame);
        const level = Math.sqrt(frame.reduce((sum, value) => sum + value * value, 0) / frame.length);
        const now = Date.now();
        floor = Math.min(floor * 1.003, Math.max(level, 0.001));
        if (level > Math.max(0.008, floor * 4)) {
          loudAt = now;
          loudCount++;
        }
        const heard = loudCount >= 2;
        if (heard ? now - loudAt > QUIET_MS : now - began > NOTHING_HEARD_MS) finish.current?.();
        else if (now - began > (MAX_SPEECH_SECONDS - 1) * 1000) finish.current?.();
      }, CHECK_MS);
      const close = () => {
        window.clearInterval(timer);
        source.disconnect();
        release();
      };

      recorder.ondataavailable = (event) => { if (event.data.size) parts.push(event.data); };
      recorder.onstop = () => {
        close();
        if (attempt.current !== id) return;
        discard.current = null;
        finish.current = null;
        if (loudCount < 2) {
          setPhase("idle");
          return setError("Nothing was heard. Check your microphone and try again.");
        }
        void process(id, audio, new Blob(parts, { type: recorder.mimeType }));
      };
      const stopRecorder = () => { if (recorder.state !== "inactive") recorder.stop(); };
      finish.current = stopRecorder;
      discard.current = () => { stopRecorder(); close(); };
      recorder.start();
    } catch {
      release();
      setPhase("idle");
      setError("The microphone could not start. Try again.");
    }
  }, [cancel, process]);

  const browserCanHelp = browser.supported === true && transcribe;
  const { listening: browserListening, start: browserStart, stop: browserStop, cancel: browserCancel, clearError: browserClear } = browser;
  const clearError = useCallback(() => { setError(""); browserClear(); }, [browserClear]);

  return {
    supported: supported === null ? null : supported || browserCanHelp,
    listening: phase === "listening" || browserListening,
    /** The recording is being turned into text. */
    working: phase === "working",
    error: browser.error || error,
    start: useCallback(() => {
      browserClear();
      if (browserCanHelp && (!supported || Date.now() < backupUntil)) { setError(""); browserStart(); } else void start();
    }, [browserCanHelp, supported, browserClear, browserStart, start]),
    stop: useCallback(() => { if (browserListening) browserStop(); else if (finish.current) finish.current(); else cancel(); }, [browserListening, browserStop, cancel]),
    /** Stop and throw away what was heard. */
    cancel: useCallback(() => { browserCancel(); cancel(); }, [browserCancel, cancel]),
    clearError
  };
}
