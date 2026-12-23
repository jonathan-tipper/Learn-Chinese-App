import { z } from "zod";
import { getUserIdFromRequest } from "@/lib/auth";
import { badRequest, ok, withRequestContext } from "@/lib/http";
import { hanOnly } from "@/lib/lesson";
import { TRANSCRIPTION_MODEL } from "@/lib/models";
import { MAX_SPEECH_SECONDS, SPEECH_RATE, wavSeconds } from "@/lib/wav";
import { transcribeSpeech, transcriptionCostMicros } from "@/server/llm/transcribe";
import { logAgentRun } from "@/server/store";
import { getLesson } from "@/server/store/lessons";

export const runtime = "nodejs";

const MAX_BYTES = 44 + (MAX_SPEECH_SECONDS + 1) * SPEECH_RATE * 2;

export const POST = withRequestContext(async (request: Request) => {
  const userId = await getUserIdFromRequest(request);
  const tooLong = () => ok({ error: `Keep each recording under ${MAX_SPEECH_SECONDS} seconds.` }, 413);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES) return tooLong();
  const audio = await request.arrayBuffer();
  if (audio.byteLength > MAX_BYTES) return tooLong();
  const seconds = wavSeconds(audio);
  if (!seconds) return badRequest("Send a mono 16 kHz WAV recording.");

  const lessonId = new URL(request.url).searchParams.get("lesson");
  // Only hints, so a lesson that cannot be read must not stop the learner being heard.
  const lesson = z.string().uuid().safeParse(lessonId).success ? await getLesson(userId, lessonId!).catch(() => null) : null;
  const keywords = lesson ? lesson.content.exchanges.map((item) => hanOnly(item.reply.hanzi)).concat(lesson.content.phrases.map((item) => hanOnly(item.hanzi))) : [];

  const started = Date.now();
  const transcript = await transcribeSpeech(audio, seconds, Array.from(new Set(keywords)), { userId, purpose: "Transcription" }, request.signal);
  await logAgentRun({
    userId,
    nodeName: "Transcription",
    provider: `openai:${TRANSCRIPTION_MODEL}`,
    tokens: 0,
    latencyMs: Date.now() - started,
    costEstimate: transcriptionCostMicros(seconds) / 1_000_000
  });
  return ok({ transcript });
});
