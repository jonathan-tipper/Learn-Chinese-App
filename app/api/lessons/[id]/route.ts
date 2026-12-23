import { z } from "zod";
import { getUserIdFromRequest } from "@/lib/auth";
import { notFound, ok, parseBody, withRequestContext } from "@/lib/http";
import type { Lesson } from "@/lib/lesson";
import { lessonActionSchema } from "@/lib/schemas";
import {
  completeStep,
  deleteLesson,
  finishLesson,
  reflectOnLesson,
  rehearseLesson,
  restartRehearsal,
  submitWriting
} from "@/server/lessons/service";
import { getLesson } from "@/server/store/lessons";

type Context = { params: Promise<{ id: string }> };

async function identify(request: Request, context: Context) {
  const userId = await getUserIdFromRequest(request);
  const id = z.string().uuid().safeParse((await context.params).id);
  return { userId, id: id.success ? id.data : null };
}

const respond = (lesson: Lesson | null) => lesson ? ok({ lesson }) : notFound("Lesson not found.");

export const GET = withRequestContext(async (request: Request, context: Context) => {
  const { userId, id } = await identify(request, context);
  return respond(id ? await getLesson(userId, id) : null);
});

export const POST = withRequestContext(async (request: Request, context: Context) => {
  const { userId, id } = await identify(request, context);
  if (!id) return respond(null);
  const body = await parseBody(request, lessonActionSchema);
  switch (body.action) {
    case "step": return respond(await completeStep(userId, id, body));
    case "rehearse": return respond(await rehearseLesson(userId, id, body, request.signal));
    case "restart": return respond(await restartRehearsal(userId, id));
    case "write": return respond(await submitWriting(userId, id, body.text, request.signal));
    case "finish": return respond(await finishLesson(userId, id));
    case "reflect": return respond(await reflectOnLesson(userId, id, body));
  }
});

export const DELETE = withRequestContext(async (request: Request, context: Context) => {
  const { userId, id } = await identify(request, context);
  return id && await deleteLesson(userId, id) ? ok({ ok: true }) : notFound("Lesson not found.");
});
