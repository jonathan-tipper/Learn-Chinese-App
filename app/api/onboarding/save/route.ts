import { env } from "@/lib/env";
import { getUserIdFromRequest } from "@/lib/auth";
import { errorResponse, ok, parseBody, withRequestContext } from "@/lib/http";
import { onboardingSchema } from "@/lib/schemas";
import type { Profile } from "@/lib/types";
import { ensureLearningPlan } from "@/server/agents/curriculumPlanner";
import { getProfile, saveProfile } from "@/server/store";

const DEFAULT_FIRST_WEEK = [
  "Day 1: Greetings + self-introduction",
  "Day 2: Ordering food/drink",
  "Day 3: Directions and transport",
  "Day 4: Work small talk",
  "Day 5: Review + roleplay"
];

async function saveOnboardingHandler(request: Request) {
  try {
    const userId = await getUserIdFromRequest(request);
    const body = await parseBody(request, onboardingSchema);
    const previous = await getProfile(userId);

    const profile: Profile = {
      userId,
      goals: body.goals,
      interests: body.interests,
      level: body.level,
      timezone: body.timezone,
      coachStyle: body.coachStyle,
      minutesPerDay: body.minutesPerDay,
      preferredSimpleModel: body.preferredSimpleModel ?? previous?.preferredSimpleModel ?? env.openaiSimpleModel,
      preferredComplexModel: body.preferredComplexModel ?? previous?.preferredComplexModel ?? env.openaiComplexModel,
      reminderHour: body.reminderHour === undefined ? previous?.reminderHour ?? null : body.reminderHour,
      lastReminderDate: previous?.lastReminderDate
    };

    await saveProfile(profile);

    // A tutor model or reminder edit should not replace a learner's current week.
    const replan = !previous || previous.level !== profile.level || previous.timezone !== profile.timezone
      || previous.coachStyle !== profile.coachStyle || previous.minutesPerDay !== profile.minutesPerDay
      || JSON.stringify(previous.goals) !== JSON.stringify(profile.goals)
      || JSON.stringify(previous.interests) !== JSON.stringify(profile.interests);
    const planResult = await ensureLearningPlan(userId, { force: replan }).catch(() => null);
    const firstWeekPlan = planResult
      ? planResult.plan.items.map((item) => `Day ${item.day}: ${item.title} — ${item.canDo}`)
      : DEFAULT_FIRST_WEEK;

    return ok({
      ok: true,
      profile,
      firstWeekPlan,
      plan: planResult?.plan ?? null
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export const POST = withRequestContext(saveOnboardingHandler);
