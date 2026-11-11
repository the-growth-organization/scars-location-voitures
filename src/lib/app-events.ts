"use client";

import { useEffect } from "react";

/**
 * Petits événements entre composants d'une même page (sans rechargement) : par exemple, un rappel modifié
 * dans la page Alertes rafraîchit tout de suite la cloche des alertes en haut.
 */
export type AppEvent = "alerts" | "notifications" | "chat";

export function emitAppEvent(name: AppEvent) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(`dizy:${name}`));
}

export function useAppEvent(name: AppEvent | undefined, cb: () => void) {
  useEffect(() => {
    if (!name) return;
    const h = () => cb();
    window.addEventListener(`dizy:${name}`, h);
    return () => window.removeEventListener(`dizy:${name}`, h);
  }, [name, cb]);
}
