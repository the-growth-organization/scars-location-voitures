import { resolveShortCode } from "@/server/short-links";

/** Lien court (dizy-cars.com/e2F, réécrit ici par le proxy) : redirige vers la page d'origine. */
export async function GET(req: Request, ctx: RouteContext<"/api/s/[code]">) {
  const url = await resolveShortCode((await ctx.params).code);
  return Response.redirect(url ?? new URL("/", req.url).toString(), url ? 302 : 307);
}
