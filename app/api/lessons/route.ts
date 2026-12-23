import { getUserIdFromRequest } from "@/lib/auth";
import { notFound, ok, parseBody, withRequestContext } from "@/lib/http";
import { lessonCreateSchema } from "@/lib/schemas";
import { lessonOverview, startCustomLesson, startTopicLesson } from "@/server/lessons/service";

export const maxDuration = 120;

export const GET = withRequestContext(async (request: Request) => {
  return ok(await lessonOverview(await getUserIdFromRequest(request)));
});

export const POST = withRequestContext(async (request: Request) => {
  const userId = await getUserIdFromRequest(request);
  const body = await parseBody(request, lessonCreateSchema);
  const lesson = "topicId" in body
    ? await startTopicLesson(userId, body.topicId, body.eventDate)
    : await startCustomLesson(userId, body);
  return lesson ? ok({ lesson }) : notFound("That situation is not in the library.");
});
