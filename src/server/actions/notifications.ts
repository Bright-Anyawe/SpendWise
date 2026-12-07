"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUserTransaction } from "@/lib/db/user-transaction";
import { type ActionResult, fail, ok } from "../action-result";
import { getCurrentUser, requireUser } from "../auth";
import { type FreshNotification, markAllNotificationsRead, unreadNotificationsSince } from "../data/notifications";

/** Called when the inbox has been seen. */
export async function markNotificationsRead(): Promise<ActionResult> {
  const user = await requireUser();
  try {
    const changed = await withUserTransaction(user.id, markAllNotificationsRead);
    if (changed > 0) revalidatePath("/", "layout");
  } catch {
    return fail("We couldn’t update your notifications.");
  }
  return ok(undefined);
}

const sinceSchema = z.iso.datetime({ offset: true }).nullable();

/**
 * For the open app to pop up notifications as they arrive. `since` is the last `now` this returned
 * (null on the first call, which only starts the clock). Times are the server's, so a wrong clock
 * on the device can't hide or repeat anything.
 */
export async function checkNewNotifications(since: string | null): Promise<{ now: string; items: FreshNotification[] }> {
  // A little behind the clock: a notification saved just as this runs is still picked up next time.
  // The app skips ids it has already shown.
  const now = new Date(Date.now() - 30_000).toISOString();
  const user = await getCurrentUser();
  const parsed = sinceSchema.safeParse(since);
  if (!user || !parsed.success || parsed.data === null) return { now, items: [] };
  try {
    const items = await withUserTransaction(user.id, (db) => unreadNotificationsSince(db, parsed.data!));
    return { now: items.length ? items[items.length - 1].created_at : now, items };
  } catch {
    return { now: parsed.data, items: [] };
  }
}
