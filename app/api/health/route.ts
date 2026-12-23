import { NextResponse } from "next/server";
import { checkReadiness } from "@/lib/readiness";

export const dynamic = "force-dynamic";

/** Coarse readiness for uptime checks. Deliberately reports no dependency names or reasons. */
export async function GET() {
  const ready = !(await checkReadiness());
  return NextResponse.json({ ready }, { status: ready ? 200 : 503, headers: { "cache-control": "no-store" } });
}
