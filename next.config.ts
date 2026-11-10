import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  // L'application est majoritairement dynamique (sessions, rôles, données en temps réel) :
  // on garde le rendu dynamique classique plutôt que les Cache Components.
  cacheComponents: false,
  serverExternalPackages: ["pg", "bcryptjs"],
  // Clé publique reCAPTCHA (RECAPTCHA_KEY) exposée au navigateur au moment du build.
  env: {
    NEXT_PUBLIC_RECAPTCHA_SITE_KEY: process.env.RECAPTCHA_KEY || process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY || "",
    // Identifiant du build (déploiement Netlify, sinon heure du build) : l'email « application démarrée » part une fois par build.
    APP_BUILD_STAMP: process.env.DEPLOY_ID || process.env.COMMIT_REF || new Date().toISOString(),
    APP_BUILD_COMMIT: (process.env.COMMIT_REF || "").slice(0, 7),
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "res.cloudinary.com" },
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
      { protocol: "https", hostname: "platform-lookaside.fbsbx.com" },
      { protocol: "https", hostname: "pbs.twimg.com" },
    ],
  },
  experimental: {
    serverActions: { bodySizeLimit: "4mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withNextIntl(nextConfig);
