import type { NextRequest } from "next/server";
import { incomeToCsv } from "@/lib/csv";
import { isIsoDate } from "@/lib/dates";
import { withUserTransaction } from "@/lib/db/user-transaction";
import { getCurrentUser, getProfile } from "@/server/auth";
import { listIncome } from "@/server/data/income";

const MAX_ROWS = 50_000;

/** CSV of money received: /api/export/income?from=YYYY-MM-DD&to=YYYY-MM-DD&q=search (all optional). */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return new Response("Please sign in first.", { status: 401 });
  const profile = await getProfile();
  if (!profile) return new Response("Please finish setting up your account first.", { status: 403 });

  const sp = request.nextUrl.searchParams;
  const from = sp.get("from") ?? undefined;
  const to = sp.get("to") ?? undefined;
  const q = sp.get("q")?.trim().slice(0, 60) || undefined;
  if ((from && !isIsoDate(from)) || (to && !isIsoDate(to)) || (from && to && from > to)) {
    return new Response("Choose a valid date range.", { status: 400 });
  }

  const rows = await withUserTransaction(user.id, (db) => listIncome(db, { from, to, q }, MAX_ROWS));
  const name = `spendwise-auto-money-received${from ? `-${from}` : ""}${to ? `-to-${to}` : ""}.csv`;

  return new Response(incomeToCsv(rows, profile.currency), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
