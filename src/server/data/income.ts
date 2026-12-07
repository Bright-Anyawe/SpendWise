import { one, type Queryable } from "@/lib/db/queryable";
import type { IncomeEntry } from "@/lib/types/database";
import type { IncomeInput } from "@/schemas/income";

export interface IncomeFilters {
  /** Inclusive dates; omitted = no limit. */
  from?: string;
  to?: string;
  /** Matches who gave it, what it was for, or the note. */
  q?: string;
}

function where(filters: IncomeFilters): { sql: string; params: unknown[] } {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (filters.from) {
    params.push(filters.from);
    clauses.push(`received_on >= $${params.length}::date`);
  }
  if (filters.to) {
    params.push(filters.to);
    clauses.push(`received_on <= $${params.length}::date`);
  }
  if (filters.q) {
    params.push(`%${filters.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    const p = `$${params.length}`;
    clauses.push(`(source ilike ${p} or coalesce(purpose, '') ilike ${p} or coalesce(note, '') ilike ${p})`);
  }
  return { sql: clauses.length ? `where ${clauses.join(" and ")}` : "", params };
}

/** Newest first. RLS limits it to the signed-in person. */
export async function listIncome(db: Queryable, filters: IncomeFilters = {}, limit = 500): Promise<IncomeEntry[]> {
  const w = where(filters);
  const { rows } = await db.query<IncomeEntry>(
    `select * from public.income ${w.sql} order by received_on desc, created_at desc limit $${w.params.length + 1}`,
    [...w.params, limit],
  );
  return rows;
}

export interface IncomeBySource {
  source: string;
  total: number;
  count: number;
}

export interface IncomeTotals {
  total: number;
  count: number;
  /** Biggest giver first. Names are grouped ignoring case and extra spaces. */
  bySource: IncomeBySource[];
}

/** Total, count and per-giver totals for everything the filters match. */
export async function incomeTotals(db: Queryable, filters: IncomeFilters = {}): Promise<IncomeTotals> {
  const w = where(filters);
  const { rows } = await db.query<IncomeBySource>(
    `select min(btrim(source)) as source, sum(amount) as total, count(*)::int as count
       from public.income ${w.sql}
      group by lower(btrim(source))
      order by sum(amount) desc, min(btrim(source))`,
    w.params,
  );
  const bySource = rows.map((r) => ({ source: r.source, total: Number(r.total), count: Number(r.count) }));
  return {
    total: bySource.reduce((sum, r) => sum + r.total, 0),
    count: bySource.reduce((sum, r) => sum + r.count, 0),
    bySource,
  };
}

/** Givers and purposes used before, most recent first, to suggest while typing. */
export async function incomeSuggestions(db: Queryable): Promise<{ sources: string[]; purposes: string[] }> {
  // One after the other: a transaction's connection runs one query at a time.
  const sources = await db.query<{ v: string }>(
    `select min(btrim(source)) as v from public.income group by lower(btrim(source)) order by max(received_on) desc limit 30`,
  );
  const purposes = await db.query<{ v: string }>(
    `select min(btrim(purpose)) as v from public.income where purpose is not null
      group by lower(btrim(purpose)) order by max(received_on) desc limit 30`,
  );
  return { sources: sources.rows.map((r) => r.v), purposes: purposes.rows.map((r) => r.v) };
}

const COLUMNS = "amount, source, purpose, note, received_on";

function values(input: IncomeInput): unknown[] {
  return [input.amount, input.source, input.purpose, input.note, input.receivedOn];
}

export async function createIncome(db: Queryable, input: IncomeInput): Promise<IncomeEntry> {
  const row = await one<IncomeEntry>(db, `insert into public.income (${COLUMNS}) values ($1, $2, $3, $4, $5) returning *`, values(input));
  if (!row) throw new Error("The money received wasn't saved.");
  return row;
}

/** Null when it isn't the person's. */
export function updateIncome(db: Queryable, id: string, input: IncomeInput): Promise<IncomeEntry | null> {
  return one<IncomeEntry>(
    db,
    `update public.income set amount = $2, source = $3, purpose = $4, note = $5, received_on = $6 where id = $1 returning *`,
    [id, ...values(input)],
  );
}

export async function deleteIncome(db: Queryable, id: string): Promise<boolean> {
  const { rows } = await db.query("delete from public.income where id = $1 returning id", [id]);
  return rows.length > 0;
}
