import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Queryable } from "../../src/lib/db/queryable";
import { createIncome, deleteIncome, incomeSuggestions, incomeTotals, listIncome, updateIncome } from "../../src/server/data/income";
import { incomeInputSchema } from "../../src/schemas/income";
import { createTestDb, type TestDb } from "./helpers/db";

let db: TestDb;
let ama: string;
let kofi: string;

const as = <T,>(userId: string, fn: (q: Queryable) => Promise<T>) => db.asUser(userId, (tx) => fn(tx as unknown as Queryable));
const input = (v: Record<string, string>) => incomeInputSchema.parse(v);

beforeAll(async () => {
  db = await createTestDb({ appParsers: true });
  ama = await db.createUser({ displayName: "Ama" });
  kofi = await db.createUser({ displayName: "Kofi" });
});

afterAll(() => db.close());

beforeEach(async () => {
  await db.pg.exec("delete from public.income;");
});

describe("money received", () => {
  it("records, lists newest first, and totals by giver", async () => {
    await as(ama, (q) => createIncome(q, input({ amount: "50", source: "Ridge School", purpose: "Transport", receivedOn: "2026-11-03" })));
    await as(ama, (q) => createIncome(q, input({ amount: "1,200.50", source: "Kasoa Prints", purpose: "Website project", receivedOn: "2026-11-20" })));
    await as(ama, (q) => createIncome(q, input({ amount: "30", source: " ridge school ", receivedOn: "2026-12-01" })));

    const all = await as(ama, (q) => listIncome(q));
    expect(all.map((r) => r.received_on)).toEqual(["2026-12-01", "2026-11-20", "2026-11-03"]);
    expect(all[2]).toMatchObject({ amount: 50, source: "Ridge School", purpose: "Transport", note: null });

    const november = await as(ama, (q) => incomeTotals(q, { from: "2026-11-01", to: "2026-11-30" }));
    expect(november).toMatchObject({ total: 1250.5, count: 2 });

    const allTime = await as(ama, (q) => incomeTotals(q));
    expect(allTime.total).toBe(1280.5);
    // Same giver typed differently counts as one.
    expect(allTime.bySource).toEqual([
      { source: "Kasoa Prints", total: 1200.5, count: 1 },
      { source: "Ridge School", total: 80, count: 2 },
    ]);
  });

  it("searches who gave it, what for and the note", async () => {
    await as(ama, (q) => createIncome(q, input({ amount: "50", source: "Ridge School", purpose: "Transport", receivedOn: "2026-11-03" })));
    await as(ama, (q) => createIncome(q, input({ amount: "80", source: "Kasoa Prints", note: "transport to Kasoa", receivedOn: "2026-11-04" })));

    expect((await as(ama, (q) => listIncome(q, { q: "transport" }))).length).toBe(2);
    expect((await as(ama, (q) => listIncome(q, { q: "ridge" }))).map((r) => r.source)).toEqual(["Ridge School"]);
    expect(await as(ama, (q) => listIncome(q, { q: "%" }))).toEqual([]);
    expect(await as(ama, (q) => incomeSuggestions(q))).toEqual({ sources: ["Kasoa Prints", "Ridge School"], purposes: ["Transport"] });
  });

  it("edits and deletes only the person's own entries", async () => {
    const entry = await as(ama, (q) => createIncome(q, input({ amount: "50", source: "Ridge School", receivedOn: "2026-11-03" })));

    expect(await as(kofi, (q) => updateIncome(q, entry.id, input({ amount: "999", source: "Me", receivedOn: "2026-11-03" })))).toBeNull();
    expect(await as(kofi, (q) => deleteIncome(q, entry.id))).toBe(false);
    expect(await as(kofi, (q) => listIncome(q))).toEqual([]);

    const updated = await as(ama, (q) => updateIncome(q, entry.id, input({ amount: "75", source: "Ridge School", purpose: "Transport", receivedOn: "2026-11-04" })));
    expect(updated).toMatchObject({ amount: 75, purpose: "Transport", received_on: "2026-11-04" });
    expect(await as(ama, (q) => deleteIncome(q, entry.id))).toBe(true);
    expect(await as(ama, (q) => listIncome(q))).toEqual([]);
  });

  it("rejects missing giver or a bad amount", () => {
    expect(incomeInputSchema.safeParse({ amount: "50", source: "  ", receivedOn: "2026-11-03" }).success).toBe(false);
    expect(incomeInputSchema.safeParse({ amount: "0", source: "Ridge", receivedOn: "2026-11-03" }).success).toBe(false);
    expect(incomeInputSchema.parse({ amount: "50", source: " Ridge ", purpose: " ", receivedOn: "2026-11-03" })).toEqual({
      amount: "50.00",
      source: "Ridge",
      purpose: null,
      note: null,
      receivedOn: "2026-11-03",
    });
  });
});
