import type { MetadataRoute } from "next";
import { SITE_URL } from "@/server/seo";

/** Les moteurs de recherche indexent le site public, jamais les espaces privés ni l'administration. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/*/admin", "/*/manager", "/*/account", "/*/book/", "/*/contract/", "/*/after-login", "/*/set-password"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
