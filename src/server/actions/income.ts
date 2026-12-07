"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUserTransaction } from "@/lib/db/user-transaction";
import type { IncomeEntry } from "@/lib/types/database";
import { incomeInputSchema } from "@/schemas/income";
import { type ActionResult, fail, fromZodError, ok } from "../action-result";
import { requireUser } from "../auth";
import * as data from "../data/income";

const idSchema = z.uuid();

/** Records money received, or changes an entry (`id`). */
export async function saveIncome(input: unknown, id?: string): Promise<ActionResult<IncomeEntry>> {
  const user = await requireUser();
  const parsed = incomeInputSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  if (id !== undefined && !idSchema.safeParse(id).success) return fail("That entry was not found.");

  try {
    const saved = await withUserTransaction(user.id, (db) =>
      id === undefined ? data.createIncome(db, parsed.data) : data.updateIncome(db, id, parsed.data),
    );
    if (!saved) return fail("That entry was not found.");
    revalidatePath("/", "layout");
    return ok(saved);
  } catch {
    return fail("Something went wrong saving that. Please try again.");
  }
}

export async function deleteIncome(id: string): Promise<ActionResult> {
  const user = await requireUser();
  if (!idSchema.safeParse(id).success) return fail("That entry was not found.");
  try {
    const deleted = await withUserTransaction(user.id, (db) => data.deleteIncome(db, id));
    if (!deleted) return fail("That entry was not found.");
  } catch {
    return fail("Something went wrong deleting that. Please try again.");
  }
  revalidatePath("/", "layout");
  return ok(undefined);
}
