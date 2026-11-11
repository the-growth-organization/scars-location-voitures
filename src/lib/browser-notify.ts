"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Notifications du navigateur (« push » locales) : une nouvelle notification, alerte ou un nouveau message
 * s'affiche dans le système (même onglet en arrière-plan), après une seule autorisation de l'utilisateur.
 * Un service worker (/sw.js) les affiche aussi sur mobile et ouvre la bonne page au clic.
 */
export type BrowserNote = { key: string; title: string; body: string; href: string };
export type NotifyPermission = "unsupported" | "default" | "granted" | "denied";

export function notifyPermission(): NotifyPermission {
  if (typeof window === "undefined" || !("Notification" in window) || !window.isSecureContext) return "unsupported";
  return Notification.permission;
}

let swReady: Promise<ServiceWorkerRegistration | null> | null = null;
function registration() {
  if (!swReady) {
    swReady =
      typeof navigator !== "undefined" && "serviceWorker" in navigator
        ? navigator.serviceWorker.register("/sw.js").then(() => navigator.serviceWorker.ready).catch(() => null)
        : Promise.resolve(null);
  }
  return swReady;
}

export async function askNotifyPermission(): Promise<NotifyPermission> {
  if (notifyPermission() === "unsupported") return "unsupported";
  const p = await Notification.requestPermission();
  if (p === "granted") void registration();
  return p;
}

async function show(n: BrowserNote, locale: string) {
  const url = n.href.startsWith("/") && !n.href.startsWith(`/${locale}/`) ? `/${locale}${n.href}` : n.href;
  const options: NotificationOptions = { body: n.body, tag: n.key, icon: "/brand/icon-192.png", badge: "/brand/icon-192.png", data: { url } };
  const reg = await registration();
  if (reg) return reg.showNotification(n.title, options);
  const note = new Notification(n.title, options);
  note.onclick = () => {
    window.focus();
    window.location.assign(url);
    note.close();
  };
}

const SEEN_MAX = 400;
function readSeen(store: string): Set<string> | null {
  try {
    const raw = localStorage.getItem(store);
    return raw ? new Set(JSON.parse(raw) as string[]) : null;
  } catch {
    return null;
  }
}
function writeSeen(store: string, seen: Set<string>) {
  try {
    localStorage.setItem(store, JSON.stringify([...seen].slice(-SEEN_MAX)));
  } catch {
    /* stockage indisponible : on notifiera peut-être deux fois, sans gravité */
  }
}

/**
 * Affiche une notification pour chaque élément nouveau (clé jamais vue). Au premier chargement, les éléments
 * déjà présents sont seulement mémorisés (pas d'avalanche de notifications à l'ouverture).
 */
export function useBrowserNotify(items: BrowserNote[] | null, store: string, locale: string) {
  const primed = useRef(false);
  useEffect(() => {
    if (!items) return;
    const key = `dizy.notified.${store}`;
    let seen = readSeen(key);
    const first = !primed.current;
    primed.current = true;
    if (!seen) {
      writeSeen(key, new Set(items.map((i) => i.key)));
      return;
    }
    const fresh = items.filter((i) => !seen!.has(i.key));
    if (!fresh.length) return;
    seen = new Set([...seen, ...fresh.map((i) => i.key)]);
    writeSeen(key, seen);
    // Ouverture de la page après une longue absence : un seul résumé au lieu d'une rafale.
    if (notifyPermission() !== "granted") return;
    const list = first && fresh.length > 3 ? fresh.slice(0, 1) : fresh.slice(0, 5);
    for (const n of list) void show(n, locale).catch(() => undefined);
  }, [items, store, locale]);
}

/** État de l'autorisation, mis à jour après la demande. */
export function useNotifyPermission() {
  const [perm, setPerm] = useState<NotifyPermission>("unsupported");
  useEffect(() => {
    const p = notifyPermission();
    // Lecture d'une API du navigateur au montage : synchronisation unique avec l'extérieur.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPerm(p);
    if (p === "granted") void registration();
  }, []);
  return [perm, async () => setPerm(await askNotifyPermission())] as const;
}
