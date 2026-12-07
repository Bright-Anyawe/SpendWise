import { ChevronLeft, ChevronRight, Download, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { IncomeManager } from "@/components/income/income-manager";
import { addDays, todayInTimeZone } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { budgetMonthView } from "@/lib/view/budgets";
import { shiftMonth } from "@/lib/view/reports";
import { requireOnboardedProfile } from "@/server/auth";
import { getIncomePage } from "@/server/queries";

export const metadata: Metadata = { title: "Money received" };

export default function IncomePage({ searchParams }: PageProps<"/income">) {
  return (
    <main className="mx-auto flex w-full max-w-[760px] flex-col gap-4 px-5 py-5 md:px-8 md:py-8">
      <Suspense
        fallback={
          <div aria-hidden="true" className="flex flex-col gap-4">
            <div className="h-8 w-48 animate-pulse rounded-md bg-muted" />
            <div className="h-32 animate-pulse rounded-xl bg-muted" />
            <div className="h-72 animate-pulse rounded-xl bg-muted" />
          </div>
        }
      >
        <Income searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

function param(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 60) : undefined;
}

async function Income({ searchParams }: { searchParams: PageProps<"/income">["searchParams"] }) {
  const { profile } = await requireOnboardedProfile();
  const params = await searchParams;
  const today = todayInTimeZone(profile.timezone);
  const allTime = params.view === "all";
  const q = param(params.q);
  const month = budgetMonthView(param(params.ref), today);
  const monthEnd = addDays(shiftMonth(month.start, 1), -1);
  const range = allTime ? {} : { from: month.start, to: monthEnd };
  const data = await getIncomePage({ ...range, q }, month.start.slice(0, 4));
  const money = (n: number) => formatMoney(n, profile.currency);

  const hrefFor = (next: { view?: "all" | "month"; ref?: string | null; q?: string | null }) => {
    const sp = new URLSearchParams();
    const view = next.view ?? (allTime ? "all" : "month");
    if (view === "all") sp.set("view", "all");
    const ref = next.ref === undefined ? (month.isCurrent ? null : month.start) : next.ref;
    if (view === "month" && ref) sp.set("ref", ref);
    const query = next.q === undefined ? q : next.q;
    if (query) sp.set("q", query);
    const s = sp.toString();
    return s ? `/income?${s}` : "/income";
  };

  const exportParams = new URLSearchParams();
  if (!allTime) {
    exportParams.set("from", month.start);
    exportParams.set("to", monthEnd);
  }
  if (q) exportParams.set("q", q);
  const rangeLabel = allTime ? "all time" : month.label;
  const maxSource = data.totals.bySource[0]?.total ?? 0;

  return (
    <IncomeManager
      entries={data.entries}
      suggestions={data.suggestions}
      currency={profile.currency}
      today={today}
      // A past month: new entries default to that month's last day.
      defaultDay={allTime || month.isCurrent ? today : month.day}
      emptyLabel={q ? `Nothing matches “${q}” in ${rangeLabel}.` : allTime ? "Nothing recorded yet." : `Nothing recorded in ${month.label}.`}
      title={
        <div className="flex flex-col">
          <h1 className="text-2xl font-semibold tracking-[-0.01em]">Money received</h1>
          <span className="text-[13px] text-muted-foreground">Transport money, project payments, gifts and more</span>
        </div>
      }
      intro={
        <>
          <div role="tablist" aria-label="Show" className="grid grid-cols-2 gap-1 rounded-[12px] bg-muted p-1">
            {(
              [
                ["month", "By month"],
                ["all", "All time"],
              ] as const
            ).map(([value, label]) => {
              const selected = (value === "all") === allTime;
              return (
                <Link
                  key={value}
                  role="tab"
                  aria-selected={selected}
                  href={hrefFor({ view: value, ref: null })}
                  className={cn(
                    "flex h-10 items-center justify-center rounded-[9px] text-sm font-semibold",
                    selected ? "bg-card text-primary shadow-sm" : "text-muted-foreground",
                  )}
                >
                  {label}
                </Link>
              );
            })}
          </div>

          {allTime ? null : (
            <nav aria-label="Month" className="flex items-center justify-between rounded-xl border border-border bg-card px-1">
              <Link href={hrefFor({ ref: month.prevRef })} aria-label="Previous month" className="flex size-11 items-center justify-center rounded-full hover:bg-muted">
                <ChevronLeft aria-hidden="true" className="size-5" />
              </Link>
              <span className="text-[15px] font-semibold tabular-nums" aria-live="polite">
                {month.label}
              </span>
              {month.nextRef ? (
                <Link
                  href={hrefFor({ ref: month.nextRef === `${today.slice(0, 7)}-01` ? null : month.nextRef })}
                  aria-label="Next month"
                  className="flex size-11 items-center justify-center rounded-full hover:bg-muted"
                >
                  <ChevronRight aria-hidden="true" className="size-5" />
                </Link>
              ) : (
                <span aria-hidden="true" className="flex size-11 items-center justify-center text-border">
                  <ChevronRight className="size-5" />
                </span>
              )}
            </nav>
          )}

          <section className="flex flex-col gap-3 rounded-xl bg-primary p-5 text-primary-foreground">
            <h2 className="text-[13px] font-medium text-mint">
              {q ? `Received from “${q}”, ${rangeLabel}` : allTime ? "Received, all time" : `Received in ${month.label}`}
            </h2>
            <p className="text-[32px] leading-[38px] font-semibold tracking-[-0.02em] tabular-nums">{money(data.totals.total)}</p>
            <p className="flex flex-wrap gap-x-4 gap-y-1 border-t border-white/20 pt-3 text-[13px] text-mint tabular-nums">
              <span>
                {data.totals.count} {data.totals.count === 1 ? "entry" : "entries"}
              </span>
              {allTime ? null : (
                <span>
                  {month.start.slice(0, 4)}: {money(data.yearTotal)}
                </span>
              )}
              <span>All time: {money(data.allTimeTotal)}</span>
            </p>
          </section>

          <form action="/income" className="flex gap-2" role="search">
            {allTime ? <input type="hidden" name="view" value="all" /> : null}
            {!allTime && !month.isCurrent ? <input type="hidden" name="ref" value={month.start} /> : null}
            <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-md border border-input bg-card px-3 focus-within:ring-3 focus-within:ring-ring/50">
              <Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              <span className="sr-only">Search who gave it or what it was for</span>
              <input
                name="q"
                defaultValue={q ?? ""}
                placeholder="Search a school, business or purpose"
                className="min-w-0 flex-1 bg-transparent text-[15px] outline-none"
              />
            </label>
            <button type="submit" className="h-11 rounded-md border border-primary px-4 text-sm font-semibold text-primary">
              Search
            </button>
            {q ? (
              <Link href={hrefFor({ q: null })} className="flex h-11 items-center rounded-md px-3 text-sm font-semibold text-muted-foreground hover:bg-muted">
                Clear
              </Link>
            ) : null}
          </form>

          {data.totals.bySource.length > 1 ? (
            <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
              <h2 className="text-[17px] leading-6 font-semibold">Who gave you money</h2>
              <ul className="flex flex-col gap-3">
                {data.totals.bySource.slice(0, 10).map((s) => (
                  <li key={s.source} className="flex flex-col gap-1.5">
                    <Link href={hrefFor({ q: s.source })} className="flex items-baseline justify-between gap-3 text-[15px] hover:text-primary">
                      <span className="truncate font-medium">{s.source}</span>
                      <span className="shrink-0 font-semibold tabular-nums">{money(s.total)}</span>
                    </Link>
                    <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${maxSource > 0 ? Math.max((s.total / maxSource) * 100, 2) : 0}%` }} />
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {s.count} {s.count === 1 ? "time" : "times"}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {data.entries.length > 0 ? (
            <a
              href={`/api/export/income${exportParams.size ? `?${exportParams}` : ""}`}
              className="inline-flex h-10 w-fit items-center gap-2 self-end rounded-md px-3 text-sm font-semibold text-primary hover:bg-muted"
            >
              <Download aria-hidden="true" className="size-4" />
              Download {rangeLabel} as CSV
            </a>
          ) : null}
        </>
      }
    />
  );
}
