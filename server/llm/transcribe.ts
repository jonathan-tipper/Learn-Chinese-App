import OpenAI, { toFile } from "openai";
import { Converter } from "opencc-js/t2cn";
import { InferenceError } from "@/lib/inference-error";
import { TRANSCRIPTION_MODEL } from "@/lib/models";
import { openAIClient } from "./openai";
import { type SpendContext, withSpend } from "./spend";

/** $0.0045 a minute. */
const MICROS_PER_SECOND = 75;

export function transcriptionCostMicros(seconds: number) {
  return Math.ceil(seconds) * MICROS_PER_SECOND;
}

// The model sometimes answers in traditional characters. Lessons use simplified.
const toSimplified = Converter({ from: "t", to: "cn" });

/**
 * Turn one recording into text. The recording is passed on and never stored. `keywords` are words
 * the conversation makes likely. Leave them out when checking how well a set phrase was said.
 */
export async function transcribeSpeech(audio: ArrayBuffer, seconds: number, keywords: string[], spend: SpendContext, signal: AbortSignal): Promise<string> {
  const client = openAIClient();
  const cost = transcriptionCostMicros(seconds);
  return withSpend(spend, cost, signal, async (receipt) => {
    const timeout = AbortSignal.timeout(20_000);
    try {
      const file = await toFile(new Uint8Array(audio), "speech.wav", { type: "audio/wav" });
      const { text } = await client.audio.transcriptions.create(
        { file, model: TRANSCRIPTION_MODEL, languages: ["zh", "en"], response_format: "json", ...(keywords.length ? { keywords } : {}) },
        { signal: AbortSignal.any([signal, timeout]) }
      );
      receipt.charge(cost);
      return toSimplified(text.trim());
    } catch (error) {
      if (error instanceof OpenAI.APIError && [400, 401, 403, 404, 413, 422, 429].includes(error.status ?? 0)) receipt.release();
      if (signal.aborted) throw new InferenceError("Request cancelled.", 408);
      if (timeout.aborted) throw new InferenceError("Listening took too long. Try again.", 504);
      if (error instanceof OpenAI.APIError && error.status === 429) throw new InferenceError("OpenAI is busy or has reached its usage limit. Try later.", 429);
      throw new InferenceError("The coach could not hear that recording. Try again.", 502);
    }
  });
}
