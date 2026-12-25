import { getUserIdFromRequest } from "@/lib/auth";
import { ok, withRequestContext } from "@/lib/http";
import { startDailyLesson } from "@/server/lessons/service";

export const maxDuration = 120;

/** Start today's lesson, or return the one already started. */
export const POST = withRequestContext(async (request: Request) => {
  return ok({ lesson: await startDailyLesson(await getUserIdFromRequest(request)) });
});
