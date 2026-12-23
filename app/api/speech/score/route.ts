import { z } from "zod";
import { getUserIdFromRequest } from "@/lib/auth";
import { badRequest, errorResponse, ok, parseBody, withRequestContext } from "@/lib/http";
import { type PronunciationScore, deriveWeakPronunciationAreas, formatToneContrast } from "@/lib/pronunciation";
import { scorePronunciation } from "@/server/agents/pronunciationCoach";
import { recordPronunciationAttempts } from "@/server/store";

const scoreSchema = z.object({
  target: z.string().min(1).max(80),
  transcript: z.string().max(200).default(""),
  /** Tone measured on the learner's device, for one syllable said on its own. */
  heardTone: z.number().int().min(1).max(4).optional(),
  sessionId: z.string().uuid().optional()
});

function scoreTone(target: string, heardTone: number): PronunciationScore {
  const said = scorePronunciation(target, target);
  const [syllable] = said.results;
  if (said.results.length !== 1 || !syllable.target) throw new Error("Tones are checked one syllable at a time.");
  if (syllable.target.tone === heardTone) return said;
  return { ...said, score: 50, verdict: "retry", results: [{ ...syllable, status: "tone" }], toneContrastsMissed: [formatToneContrast(syllable.target.tone, heardTone)] };
}

async function scoreHandler(request: Request) {
  try {
    const userId = await getUserIdFromRequest(request);
    const body = await parseBody(request, scoreSchema);
    const result = body.heardTone ? scoreTone(body.target, body.heardTone) : scorePronunciation(body.target, body.transcript);
    if (!result.targetText) {
      return badRequest("The target phrase must contain Chinese characters.");
    }

    let weakAreas: string[] = [];
    if (body.sessionId) {
      const recorded = await recordPronunciationAttempts(userId, body.sessionId, [{
        target: result.targetText,
        transcript: result.heardText,
        score: result.score,
        toneContrastsMissed: result.toneContrastsMissed,
        soundsMissed: result.soundsMissed,
        timestamp: new Date().toISOString()
      }]);
      if (!recorded) return badRequest("Session not found");
      weakAreas = deriveWeakPronunciationAreas(recorded.all, { minCount: 1 });
    }

    return ok({ ...result, weakAreas });
  } catch (error) {
    return errorResponse(error);
  }
}

export const POST = withRequestContext(scoreHandler);
