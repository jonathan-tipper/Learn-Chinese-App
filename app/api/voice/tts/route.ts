import { getUserIdFromRequest } from "@/lib/auth";
import { ok, parseBody, withRequestContext } from "@/lib/http";
import { SPEECH_MODEL } from "@/lib/models";
import { ttsSchema } from "@/lib/schemas";
import { speechCostUsd, synthesiseSpeech } from "@/server/llm/speech";
import { logAgentRun } from "@/server/store";

export const runtime = "nodejs";

export const POST = withRequestContext(async (request: Request) => {
  const userId = await getUserIdFromRequest(request);
  const body = await parseBody(request, ttsSchema);
  const started = Date.now();
  const { audioBase64, voiceId, usage } = await synthesiseSpeech(body, { userId, purpose: "Speech" }, request.signal);
  if (usage) {
    await logAgentRun({
      userId,
      nodeName: "Speech",
      provider: `openai:${SPEECH_MODEL}`,
      tokens: usage.total_tokens ?? 0,
      latencyMs: Date.now() - started,
      costEstimate: speechCostUsd(usage)
    });
  }
  return ok({ provider: "openai", format: "audio/wav;base64", voiceId, audioBase64 });
});
