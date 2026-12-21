import type { Article } from "./types";
import tourisme from "./01-tourisme";
import villes from "./02-villes";
import activites from "./03-activites";
import nature from "./04-nature";
import industrie from "./05-industrie";

/** Ordre d'affichage sur le blog : le premier est le plus récent. */
export const articles: Article[] = [tourisme, villes, activites, nature, industrie];
