import { ChevronRight, HandCoins } from "lucide-react";
import Link from "next/link";
import { formatMoney } from "@/lib/money";
import { monthName } from "@/lib/view/dashboard";
import { getIncomeTotal } from "@/server/queries";

/** Home: money received this month, linking to the Money received page. */
export async function MoneyReceivedLink({ today, currency }: { today: string; currency: string }) {
  const total = await getIncomeTotal(`${today.slice(0, 7)}-01`, today);
  return (
    <Link href="/income" className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3.5 hover:bg-muted/60">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary">
        <HandCoins aria-hidden="true" className="size-5" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[15px] font-semibold">Money received</span>
        <span className="text-[13px] text-muted-foreground">
          {total > 0 ? `${formatMoney(total, currency)} in ${monthName(today)}` : "Record transport money, project payments and more"}
        </span>
      </span>
      <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
    </Link>
  );
}
