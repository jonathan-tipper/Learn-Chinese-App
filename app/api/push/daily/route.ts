import { NextResponse } from "next/server";
import { env, isPushEnabled } from "@/lib/env";
import { unauthorized, withRequestContext } from "@/lib/http";
import { collectReminderRun, markReminderSent } from "@/server/agents/dailyReminder";
import { sendPushToUser } from "@/server/push";

/**
 * Called hourly by .github/workflows/daily-reminders.yml with `Authorization: Bearer <CRON_SECRET>`
 * (Vercel Hobby crons are daily-only). The service-role key is also accepted for manual runs.
 *
 * The response is routine job output: aggregate counts and a stable outcome only. It never
 * contains learner IDs, messages, endpoints or provider errors.
 */
function isAuthorized(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!token) return false;
  return (env.cronSecret && token === env.cronSecret) || token === env.supabaseServiceRoleKey;
}

export type ReminderOutcome =
  | "success"
  | "no_eligible"
  | "dry_run"
  | "push_unconfigured"
  | "partial_failure"
  | "failed";

export interface ReminderCounts {
  /** Learners with a reminder hour set. */
  considered: number;
  /** Learners due a nudge this hour who have not practised today. */
  eligible: number;
  /** Eligible learners reached on at least one device. */
  sent: number;
  /** Eligible learners with no live device to notify. */
  skipped: number;
  /** Eligible learners whose delivery failed or timed out. */
  failed: number;
}

/** Only success, a legitimate empty run and a dry run are green for the scheduler. */
const STATUS: Record<ReminderOutcome, number> = {
  success: 200,
  no_eligible: 200,
  dry_run: 200,
  push_unconfigured: 503,
  partial_failure: 502,
  failed: 502
};

function report(outcome: ReminderOutcome, counts: ReminderCounts) {
  return NextResponse.json({ outcome, counts }, { status: STATUS[outcome], headers: { "cache-control": "no-store" } });
}

function deliveryOutcome(counts: ReminderCounts): ReminderOutcome {
  if (counts.eligible === 0) return "no_eligible";
  if (counts.failed === 0) return "success";
  return counts.sent > 0 || counts.skipped > 0 ? "partial_failure" : "failed";
}

async function dailyReminderHandler(request: Request) {
  if (!isAuthorized(request)) return unauthorized("Cron only");
  const counts: ReminderCounts = { considered: 0, eligible: 0, sent: 0, skipped: 0, failed: 0 };

  try {
    const dryRun = new URL(request.url).searchParams.get("dryRun") === "1";
    const run = await collectReminderRun(new Date());
    counts.considered = run.considered;
    counts.eligible = run.candidates.length;

    // A dry run never sends or marks anything, whatever the push configuration.
    if (dryRun) return report("dry_run", counts);
    if (!isPushEnabled()) return report("push_unconfigured", counts);

    for (const candidate of run.candidates) {
      try {
        const result = await sendPushToUser(candidate.profile.userId, { ...candidate.message, tag: "daily-reminder" });
        if (result.sent > 0) {
          await markReminderSent(candidate.profile, candidate.localDate);
          counts.sent += 1;
        } else if (result.attempted - result.staleRemoved === 0) {
          // No subscription, or every device has unsubscribed: nothing to deliver to.
          counts.skipped += 1;
        } else {
          counts.failed += 1;
        }
      } catch {
        counts.failed += 1;
      }
    }

    const outcome = deliveryOutcome(counts);
    if (outcome !== "success" && outcome !== "no_eligible") {
      console.error(JSON.stringify({ event: "reminder_run_failed", outcome, counts }));
    }
    return report(outcome, counts);
  } catch {
    // Store or configuration failure before delivery: report a generic failure only.
    console.error(JSON.stringify({ event: "reminder_run_failed", outcome: "failed", counts }));
    return report("failed", counts);
  }
}

export const GET = withRequestContext(dailyReminderHandler);
export const POST = withRequestContext(dailyReminderHandler);
