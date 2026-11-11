import { markMessageRead, readTrackingToken } from "@/server/message-tracking";

const GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

/** Pixel d'ouverture d'un email suivi : l'email est marqué comme lu. */
export async function GET(_req: Request, ctx: RouteContext<"/api/t/[token]">) {
  const id = readTrackingToken((await ctx.params).token);
  if (id) await markMessageRead(id, "pixel");
  return new Response(new Uint8Array(GIF), { headers: { "content-type": "image/gif", "cache-control": "no-store, max-age=0" } });
}
