"use client";

import { BellRing, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { enablePushOnThisDevice, pushTurnedOffByPerson, VAPID_PUBLIC_KEY } from "@/lib/pwa/enable-push";
import { pushSupport, readBrowserTraits } from "@/lib/pwa/push-client";
import { checkNewNotifications } from "@/server/actions/notifications";
import { isThisDeviceSubscribed } from "@/server/actions/push";

const POLL_MS = 60_000;
const DISMISSED_KEY = "spendwise:popup-prompt-dismissed-until";

/**
 * While SpendWise is open, pops up each new notification as it arrives: a toast inside the app and,
 * when the window isn't in front, a system notification (unless a push already showed it). Also keeps this device's push subscription working once allowed.
 */
export function NotificationPopups() {
  const router = useRouter();

  useEffect(() => {
    let since: string | null = null;
    let stopped = false;
    let running = false;
    const shown = new Set<string>();

    async function poll() {
      if (running || stopped) return;
      running = true;
      try {
        const result = await checkNewNotifications(since);
        if (stopped) return;
        since = result.now;
        const fresh = result.items.filter((n) => !shown.has(n.id));
        if (fresh.length === 0) return;
        fresh.forEach((n) => shown.add(n.id));

        const inFront = document.visibilityState === "visible" && document.hasFocus();
        for (const n of fresh) {
          toast(n.title, {
            description: n.body,
            duration: 10_000,
            icon: <BellRing aria-hidden="true" className="size-4 text-primary" />,
            action: { label: "View", onClick: () => router.push(n.url) },
          });
          if (!inFront) await showSystemNotification(n);
        }
        router.refresh(); // the bell's unread count
      } catch {
        // Offline or the server is busy: try again next time.
      } finally {
        running = false;
      }
    }

    void poll();
    const timer = window.setInterval(poll, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && void poll();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [router]);

  return <PopupPrompt />;
}

// Tags of notifications a push already showed on this device (public/sw.js tells open pages).
const pushedTags = new Set<string>();
if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("message", (event: MessageEvent) => {
    if (event.data?.type === "push-shown" && typeof event.data.tag === "string") pushedTags.add(event.data.tag);
  });
}

async function showSystemNotification(n: { title: string; body: string; url: string; tag: string }) {
  if (!("Notification" in window) || Notification.permission !== "granted" || pushedTags.has(n.tag)) return;
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    // Already on screen (a push got there first): leave it.
    if (registration && (await registration.getNotifications({ tag: n.tag })).length > 0) return;
    const options = { body: n.body, icon: "/icons/icon-192", badge: "/icons/badge-96", tag: n.tag, data: { url: n.url } };
    if (registration) await registration.showNotification(n.title, options);
    else new Notification(n.title, options).onclick = () => window.focus();
  } catch {
    // Some browsers refuse page notifications; the toast is still there.
  }
}

type PromptState = "hidden" | "ask";

function promptDismissed(): boolean {
  try {
    return Number(localStorage.getItem(DISMISSED_KEY) ?? 0) > Date.now();
  } catch {
    return false;
  }
}

/**
 * "Get pop-up notifications on this device": shown when the browser can do pushes but hasn't been
 * asked yet. Once allowed, quietly re-subscribes a device whose subscription was lost or expired.
 */
function PopupPrompt() {
  const [state, setState] = useState<PromptState>("hidden");
  const [pending, startTransition] = useTransition();
  const checked = useRef(false);

  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    if (!VAPID_PUBLIC_KEY || pushSupport(readBrowserTraits()) !== "supported") return;
    let cancelled = false;
    (async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration || cancelled) return;
      if (Notification.permission === "default") {
        if (!promptDismissed() && !pushTurnedOffByPerson()) setState("ask");
        return;
      }
      if (Notification.permission !== "granted" || pushTurnedOffByPerson()) return;
      // Allowed before: make sure this device is still subscribed on this account.
      const subscription = await registration.pushManager.getSubscription();
      if (subscription && (await isThisDeviceSubscribed(subscription.endpoint))) return;
      await enablePushOnThisDevice(false);
    })().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  if (state === "hidden") return null;

  function turnOn() {
    startTransition(async () => {
      const result = await enablePushOnThisDevice(true);
      setState("hidden");
      if (result.ok) toast("Pop-up notifications are on for this device.");
      else if (result.reason === "denied") toast.error("Notifications are blocked in this browser’s settings. Allow them for this site, then reload.");
      else if (result.reason === "error") toast.error(result.message ?? "We couldn’t turn notifications on. Try again from Settings.");
    });
  }

  function notNow() {
    try {
      localStorage.setItem(DISMISSED_KEY, String(Date.now() + 7 * 24 * 60 * 60 * 1000));
    } catch {
      // Private mode: it just shows again next visit.
    }
    setState("hidden");
  }

  return (
    <div role="region" aria-label="Pop-up notifications" className="mx-auto w-full max-w-[1200px] px-5 pt-4 md:px-8">
      <div className="flex items-start gap-3 rounded-xl border border-primary/30 bg-secondary px-4 py-3.5">
        <BellRing aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
        <div className="flex min-w-0 flex-1 flex-col gap-2.5">
          <p className="text-sm leading-5 text-[#14532d]">
            <strong className="font-semibold">Get pop-up notifications on this device.</strong> Reminders and budget alerts appear on your screen,
            even when SpendWise is closed. Your browser will ask you to allow them.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={turnOn}
              disabled={pending}
              className="h-10 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
            >
              {pending ? "Turning on…" : "Turn on"}
            </button>
            <button type="button" onClick={notNow} className="h-10 rounded-md px-3 text-sm font-semibold text-muted-foreground hover:bg-muted">
              Not now
            </button>
          </div>
        </div>
        <button type="button" onClick={notNow} aria-label="Dismiss" className="-m-1.5 flex size-9 shrink-0 items-center justify-center rounded-full hover:bg-muted">
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
    </div>
  );
}
