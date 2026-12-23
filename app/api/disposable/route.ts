export async function GET(_request: Request, context: { params: string }) {
  return Response.json({ params: context.params });
}
