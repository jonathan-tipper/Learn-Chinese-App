import { getUserIdFromRequest } from "@/lib/auth";
import { errorResponse, ok, withRequestContext } from "@/lib/http";
import { ensureLearningPlan, planItemForDate } from "@/server/agents/curriculumPlanner";

async function respondWithPlan(userId: string, force: boolean) {
  const result = await ensureLearningPlan(userId, { force, keepOnDenial: force });
  return ok({
    plan: result.plan,
    today: planItemForDate(result.plan, result.todayDate) ?? null,
    todayDate: result.todayDate,
    generated: result.generated
  });
}

async function getPlanHandler(request: Request) {
  try {
    const userId = await getUserIdFromRequest(request);
    return await respondWithPlan(userId, false);
  } catch (error) {
    return errorResponse(error);
  }
}

async function regeneratePlanHandler(request: Request) {
  try {
    const userId = await getUserIdFromRequest(request);
    return await respondWithPlan(userId, true);
  } catch (error) {
    return errorResponse(error);
  }
}

export const GET = withRequestContext(getPlanHandler);
export const POST = withRequestContext(regeneratePlanHandler);
