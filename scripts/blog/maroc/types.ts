import type { LOCALES } from "../../../src/db/schema";

export type BlogLocale = (typeof LOCALES)[number];

/** Texte d'un article dans une langue. Dans html, {L} est remplacé par la langue (liens internes /{L}/...). */
export type ArticleText = {
  title: string;
  excerpt: string;
  metaTitle: string;
  metaDescription: string;
  coverAlt: string;
  html: string;
};

export type Article = {
  slug: string;
  /** https://..., cloudinary:dossier/image.jpg (compte lu dans CLOUDINARY_CLOUD_NAME) ou /uploads/... ; vide = pas d'image (à ajouter dans le back-office) */
  coverUrl: string;
  /** Photo de couverture : auteur et licence, affichés en fin d'article (licenseUrl vide = domaine public) */
  photo?: { author: string; license: string; licenseUrl: string; source: string };
  translations: Record<BlogLocale, ArticleText>;
};
