import { getUserIdFromRequest } from "@/lib/auth";
import { env } from "@/lib/env";
import { ok, withRequestContext } from "@/lib/http";
import { TEXT_MODELS } from "@/lib/models";

// Only offer models compatible with the tutor's structured output and pricing.
export const GET = withRequestContext(async (request: Request) => {
  await getUserIdFromRequest(request);
  return ok({
    models: TEXT_MODELS,
    defaults: { simple: env.openaiSimpleModel, complex: env.openaiComplexModel }
  });
});
