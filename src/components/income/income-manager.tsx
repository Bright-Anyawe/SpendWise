"use client";

import { HandCoins, Pencil, Plus } from "lucide-react";
import { type ReactNode, useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { ResponsiveSheet } from "@/components/common/responsive-sheet";
import { dayLabel } from "@/lib/dates";
import { formatMoney, parseAmount } from "@/lib/money";
import type { IncomeEntry } from "@/lib/types/database";
import { cn } from "@/lib/utils";
import { deleteIncome, saveIncome } from "@/server/actions/income";

/** Offered while typing what the money was for; anything else can be typed too. */
const COMMON_PURPOSES = ["Transport", "Project", "Allowance", "Payment for work", "Gift", "Refund"];

type Editing = { mode: "new" } | { mode: "edit"; entry: IncomeEntry };

export function IncomeManager({
  title,
  intro,
  entries,
  suggestions,
  currency,
  today,
  defaultDay,
  emptyLabel,
}: {
  title: ReactNode;
  intro?: ReactNode;
  entries: IncomeEntry[];
  suggestions: { sources: string[]; purposes: string[] };
  currency: string;
  today: string;
  /** Date a new entry starts with. */
  defaultDay: string;
  emptyLabel: string;
}) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const money = (n: number) => formatMoney(n, currency);

  // Grouped by day, newest first (entries already come sorted).
  const days: { day: string; total: number; items: IncomeEntry[] }[] = [];
  for (const e of entries) {
    const last = days[days.length - 1];
    if (last && last.day === e.received_on) {
      last.items.push(e);
      last.total += e.amount;
    } else days.push({ day: e.received_on, total: e.amount, items: [e] });
  }

  return (
    <>
      <header className="flex items-center justify-between gap-3">
        {title}
        <button
          type="button"
          onClick={() => setEditing({ mode: "new" })}
          className="inline-flex h-11 shrink-0 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
        >
          <Plus aria-hidden="true" className="size-[18px]" />
          <span>
            Add<span className="sr-only sm:not-sr-only"> money received</span>
          </span>
        </button>
      </header>
      {intro}

      {days.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed border-primary/40 bg-secondary p-5">
          <HandCoins aria-hidden="true" className="size-7 text-primary" />
          <h2 className="text-[17px] font-semibold text-secondary-foreground">{emptyLabel}</h2>
          <p className="text-sm text-muted-foreground">
            Each time a school, business or anyone else gives you money (transport, a small project, an allowance), add it here.
            You can look back at who gave what, and when, any time.
          </p>
          <button
            type="button"
            onClick={() => setEditing({ mode: "new" })}
            className="h-11 rounded-md bg-primary px-4 text-[15px] font-semibold text-primary-foreground hover:bg-primary-hover"
          >
            Add money received
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {days.map((d) => (
            <section key={d.day} className="flex flex-col gap-2">
              <h2 className="flex items-baseline justify-between px-1 text-[13px] font-semibold text-muted-foreground">
                <span>{dayLabel(d.day, today)}</span>
                <span className="tabular-nums">{money(d.total)}</span>
              </h2>
              <ul className="rounded-xl border border-border bg-card">
                {d.items.map((e, i) => (
                  <li key={e.id} className={cn(i > 0 && "border-t border-muted")}>
                    <button
                      type="button"
                      onClick={() => setEditing({ mode: "edit", entry: e })}
                      aria-label={`Edit ${money(e.amount)} from ${e.source}`}
                      className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                    >
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary">
                        <HandCoins aria-hidden="true" className="size-5" />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="truncate text-[15px] font-semibold">{e.source}</span>
                        {e.purpose || e.note ? (
                          <span className="truncate text-[13px] text-muted-foreground">{[e.purpose, e.note].filter(Boolean).join(" · ")}</span>
                        ) : null}
                      </span>
                      <span className="shrink-0 text-[15px] font-semibold text-primary tabular-nums">+{money(e.amount)}</span>
                      <Pencil aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {entries.length >= 500 ? <p className="text-center text-xs text-muted-foreground">Showing the latest 500. Download the CSV for everything.</p> : null}
        </div>
      )}

      <ResponsiveSheet
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        title={editing?.mode === "edit" ? "Edit money received" : "Add money received"}
      >
        {editing ? (
          <IncomeForm
            entry={editing.mode === "edit" ? editing.entry : null}
            suggestions={suggestions}
            currency={currency}
            today={today}
            defaultDay={defaultDay}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </ResponsiveSheet>
    </>
  );
}

function IncomeForm({
  entry,
  suggestions,
  currency,
  today,
  defaultDay,
  onDone,
}: {
  entry: IncomeEntry | null;
  suggestions: { sources: string[]; purposes: string[] };
  currency: string;
  today: string;
  defaultDay: string;
  onDone: () => void;
}) {
  const ids = useId();
  const [amount, setAmount] = useState(entry ? String(entry.amount) : "");
  const [source, setSource] = useState(entry?.source ?? "");
  const [purpose, setPurpose] = useState(entry?.purpose ?? "");
  const [note, setNote] = useState(entry?.note ?? "");
  const [receivedOn, setReceivedOn] = useState(entry?.received_on ?? defaultDay);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | undefined>>({});
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, startTransition] = useTransition();
  const purposes = [...new Set([...suggestions.purposes, ...COMMON_PURPOSES])];
  const inputClass = "h-12 rounded-md border border-input bg-card px-3 text-base font-normal outline-none focus:ring-3 focus:ring-ring/50";

  function submit() {
    const errors: Record<string, string | undefined> = {};
    if (!parseAmount(amount)) errors.amount = "Enter an amount above 0, like 50.";
    if (!source.trim()) errors.source = "Enter who gave you the money.";
    if (!receivedOn) errors.receivedOn = "Choose the date you got it.";
    setFieldErrors(errors);
    if (Object.values(errors).some(Boolean)) return;
    setError(null);
    startTransition(async () => {
      const result = await saveIncome({ amount, source, purpose, note, receivedOn }, entry?.id);
      if (!result.ok) {
        setError(result.error);
        if (result.fieldErrors) setFieldErrors(Object.fromEntries(Object.entries(result.fieldErrors).map(([k, v]) => [k, v?.[0]])));
        return;
      }
      toast(entry ? "Saved" : `Added ${formatMoney(result.data.amount, currency)} from ${result.data.source}`);
      onDone();
    });
  }

  function remove() {
    if (!entry) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    startTransition(async () => {
      const result = await deleteIncome(entry.id);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast("Deleted");
      onDone();
    });
  }

  const fieldError = (key: string) =>
    fieldErrors[key] ? (
      <span id={`${ids}-${key}-error`} className="text-[13px] font-normal text-destructive">
        {fieldErrors[key]}
      </span>
    ) : null;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label htmlFor={`${ids}-amount`} className="flex flex-col gap-1.5 text-sm font-semibold">
        Amount
        <span className="flex h-[52px] overflow-hidden rounded-md border border-input bg-card focus-within:ring-3 focus-within:ring-ring/50">
          <span className="flex items-center border-r border-input bg-muted px-3.5 text-[15px] font-semibold text-muted-foreground">{currency}</span>
          <input
            id={`${ids}-amount`}
            inputMode="decimal"
            value={amount}
            autoFocus={!entry}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="e.g. 50"
            aria-invalid={Boolean(fieldErrors.amount)}
            aria-describedby={fieldErrors.amount ? `${ids}-amount-error` : undefined}
            className="min-w-0 flex-1 bg-transparent px-3.5 text-base font-normal tabular-nums outline-none"
          />
        </span>
        {fieldError("amount")}
      </label>

      <label htmlFor={`${ids}-source`} className="flex flex-col gap-1.5 text-sm font-semibold">
        Who gave it
        <input
          id={`${ids}-source`}
          list={`${ids}-sources`}
          value={source}
          onChange={(e) => setSource(e.target.value)}
          maxLength={60}
          placeholder="e.g. St. Mary’s School"
          autoComplete="off"
          aria-invalid={Boolean(fieldErrors.source)}
          aria-describedby={fieldErrors.source ? `${ids}-source-error` : undefined}
          className={inputClass}
        />
        <datalist id={`${ids}-sources`}>
          {suggestions.sources.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        {fieldError("source")}
      </label>

      <label htmlFor={`${ids}-purpose`} className="flex flex-col gap-1.5 text-sm font-semibold">
        What it was for <span className="text-xs font-normal text-muted-foreground">Optional</span>
        <input
          id={`${ids}-purpose`}
          list={`${ids}-purposes`}
          value={purpose}
          onChange={(e) => setPurpose(e.target.value)}
          maxLength={60}
          placeholder="e.g. Transport"
          autoComplete="off"
          className={inputClass}
        />
        <datalist id={`${ids}-purposes`}>
          {purposes.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
        {fieldError("purpose")}
      </label>

      <div className="flex flex-wrap gap-2" aria-label="Quick picks for what it was for">
        {COMMON_PURPOSES.slice(0, 4).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => setPurpose(p)}
            aria-pressed={purpose === p}
            className={cn(
              "h-9 rounded-full border px-3 text-[13px] font-semibold",
              purpose === p ? "border-primary bg-secondary text-primary" : "border-border bg-card text-muted-foreground hover:bg-muted",
            )}
          >
            {p}
          </button>
        ))}
      </div>

      <label htmlFor={`${ids}-date`} className="flex flex-col gap-1.5 text-sm font-semibold">
        Date received
        <input
          id={`${ids}-date`}
          type="date"
          value={receivedOn}
          max={today}
          min="2000-01-01"
          onChange={(e) => setReceivedOn(e.target.value)}
          aria-invalid={Boolean(fieldErrors.receivedOn)}
          aria-describedby={fieldErrors.receivedOn ? `${ids}-receivedOn-error` : undefined}
          className={inputClass}
        />
        {fieldError("receivedOn")}
      </label>

      <label htmlFor={`${ids}-note`} className="flex flex-col gap-1.5 text-sm font-semibold">
        Note <span className="text-xs font-normal text-muted-foreground">Optional</span>
        <textarea
          id={`${ids}-note`}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={280}
          rows={2}
          placeholder="e.g. Visit to the Accra branch"
          className="rounded-md border border-input bg-card px-3 py-2.5 text-base font-normal outline-none focus:ring-3 focus:ring-ring/50"
        />
        {fieldError("note")}
      </label>

      {error ? (
        <p role="alert" className="rounded-md bg-danger-bg px-4 py-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <button type="submit" disabled={pending} className="h-[52px] rounded-[14px] bg-primary text-base font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-60">
        {pending ? "Saving…" : entry ? "Save" : "Add money received"}
      </button>
      {entry ? (
        <button type="button" onClick={remove} disabled={pending} className="h-11 rounded-md text-[15px] font-semibold text-destructive hover:bg-danger-bg">
          {confirmDelete ? "Tap again to delete this entry" : "Delete"}
        </button>
      ) : null}
    </form>
  );
}
