import { readFile } from "fs/promises";
import path from "path";

/**
 * Stroke order data for one character, from Make Me a Hanzi through hanzi-writer-data (Arphic
 * Public License). Public, unchanging reference data: no account needed, and safe to cache.
 */
export async function GET(_request: Request, context: { params: Promise<{ character: string }> }) {
  const { character } = await context.params;
  if (!/^\p{Script=Han}$/u.test(character)) return new Response(null, { status: 404 });
  try {
    const data = await readFile(path.join(process.cwd(), "node_modules/hanzi-writer-data", `${character}.json`), "utf8");
    return new Response(data, {
      headers: { "content-type": "application/json", "cache-control": "public, max-age=31536000, immutable" }
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
