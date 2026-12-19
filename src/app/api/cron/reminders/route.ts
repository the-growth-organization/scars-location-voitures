import { NextResponse } from "next/server";
import { checkCronKey, runAutoReminders } from "@/server/auto-reminders";

export const dynamic = "force-dynamic";

/** Rappels automatiques, appelés toutes les heures par la fonction programmée Netlify (netlify/functions/reminders.mjs). */
export async function POST(req: Request) {
  if (!checkCronKey(req.headers.get("authorization"))) return new NextResponse("Forbidden", { status: 403 });
  return NextResponse.json(await runAutoReminders());
}
