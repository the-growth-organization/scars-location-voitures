import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "./i18n/routing";

const intl = createMiddleware(routing);
/** Lien court du site (dizy-cars.com/e2F) : une majuscule ou un chiffre, jamais une page ni une langue. */
const SHORT = /^\/(?=[A-Za-z0-9]*[A-Z0-9])[A-Za-z0-9]{3,12}$/;

/** Next.js 16 : "proxy" remplace "middleware". Préfixe de langue (/fr, /ar, /ja…) et liens courts. */
export function proxy(req: NextRequest) {
  if (SHORT.test(req.nextUrl.pathname)) return NextResponse.rewrite(new URL(`/api/s${req.nextUrl.pathname}`, req.url));
  return intl(req);
}

export const config = {
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
