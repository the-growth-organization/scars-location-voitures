import { createHmac } from "node:crypto";

/**
 * Fonction programmée Netlify : toutes les heures, envoie les rappels automatiques (prise en charge, retour).
 * Réglages : Administration → Campagne → Messages automatiques. Aucune variable de plus (clé dérivée d'AUTH_SECRET).
 */
export default async () => {
  const base = (process.env.URL || process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "");
  const secret = process.env.AUTH_SECRET;
  if (!base || !secret) return new Response("not configured", { status: 200 });
  const key = createHmac("sha256", secret).update("dizy-cron").digest("hex");
  const res = await fetch(`${base}/api/cron/reminders`, { method: "POST", headers: { authorization: `Bearer ${key}` } });
  console.log("[rappels]", res.status, await res.text());
  return new Response("ok");
};

export const config = { schedule: "@hourly" };
