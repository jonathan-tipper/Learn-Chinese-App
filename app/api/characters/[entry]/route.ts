import { getUserIdFromRequest } from "@/lib/auth";
import { badRequest, errorResponse, ok, withRequestContext } from "@/lib/http";
import { NextResponse } from "next/server";
import {
  CardRebuildForbiddenError,
  getOrCreateCharacterCard,
  isValidCharacterEntry
} from "@/server/agents/characterCards";

async function characterCardHandler(request: Request, context: { params: Promise<{ entry: string }> }) {
  try {
    const userId = await getUserIdFromRequest(request);
    const { entry: rawEntry } = await context.params;
    const entry = decodeURIComponent(rawEntry ?? "").trim();
    if (!isValidCharacterEntry(entry)) {
      return badRequest("Provide 1 to 4 Chinese characters.");
    }

    // Shared content is built from the entry alone: any pinyin or gloss on the URL is ignored.
    const { searchParams } = new URL(request.url);
    const result = await getOrCreateCharacterCard(entry, {
      userId,
      rebuild: searchParams.get("refresh") === "1"
    });

    return ok({ card: result.card, cached: result.cached });
  } catch (error) {
    if (error instanceof CardRebuildForbiddenError) {
      return NextResponse.json({ error: error.message, code: "FORBIDDEN" }, { status: 403 });
    }
    return errorResponse(error);
  }
}

export const GET = withRequestContext(characterCardHandler);
