"use client";

import { savePushSubscription } from "@/server/actions/push";
import { vapidKeyToBytes } from "./push-client";

export const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

// Set when the person turns notifications off in Settings, so the app doesn't quietly turn them back on.
const OFF_KEY = "spendwise:push-off";

export function pushTurnedOffByPerson(): boolean {
  try {
    return localStorage.getItem(OFF_KEY) === "1";
  } catch {
    return false;
  }
}

export function rememberPushChoice(on: boolean): void {
  try {
    if (on) localStorage.removeItem(OFF_KEY);
    else localStorage.setItem(OFF_KEY, "1");
  } catch {
    // Private mode: nothing to remember.
  }
}

export type EnableResult = { ok: true } | { ok: false; reason: "denied" | "dismissed" | "error"; message?: string };

/**
 * Subscribes this browser to pushes and saves it on the account. Asks for permission first when
 * `askPermission` (must then be called from a click); otherwise only works if already granted.
 */
export async function enablePushOnThisDevice(askPermission: boolean): Promise<EnableResult> {
  const permission = askPermission ? await Notification.requestPermission() : Notification.permission;
  if (permission === "denied") return { ok: false, reason: "denied" };
  if (permission !== "granted") return { ok: false, reason: "dismissed" };
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription =
      (await registration.pushManager.getSubscription()) ??
      (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKeyToBytes(VAPID_PUBLIC_KEY) }));
    const result = await savePushSubscription(subscription.toJSON());
    if (!result.ok) return { ok: false, reason: "error", message: result.error };
    rememberPushChoice(true);
    return { ok: true };
  } catch {
    return { ok: false, reason: "error" };
  }
}
