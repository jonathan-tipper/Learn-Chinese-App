import { authedFetch } from "@/lib/authed-fetch";

export async function loadSpeechAudio(payload: { text: string; lang?: "zh" | "en"; speed: number }) {
  const response = await authedFetch("/api/voice/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  if (!response.ok) throw new Error("Speech unavailable");
  const { format, audioBase64 } = await response.json();
  if (!audioBase64 || !["audio/wav;base64", "audio/mpeg;base64"].includes(format)) {
    throw new Error("Unexpected speech response");
  }
  return new Audio(`data:${format},${audioBase64}`);
}
