import { getUserIdFromRequest } from "@/lib/auth";
import { errorResponse, ok, withRequestContext } from "@/lib/http";
import { openMistakes } from "@/server/lessons/mistakes";
import { buildReview } from "@/server/lessons/review";
import { getAllCards, getDueCards } from "@/server/store";

async function getNextSrsCardsHandler(request: Request) {
  try {
    const userId = await getUserIdFromRequest(request);
    const { searchParams } = new URL(request.url);
    const rawLimit = Number(searchParams.get("limit") ?? 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 50) : 10;
    const [all, mistakes] = await Promise.all([getAllCards(userId), openMistakes(userId)]);
    const cards = searchParams.get("only") === "mistakes" ? mistakes.slice(0, limit) : await getDueCards(userId, limit);
    const now = Date.now();
    return ok({
      cards,
      /** The same cards, each with a way to practise it. */
      items: buildReview(cards, all),
      due: all.filter((card) => Date.parse(card.nextDueAt) <= now).length,
      mistakes: mistakes.length
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export const GET = withRequestContext(getNextSrsCardsHandler);
