import { z } from "zod";
import { amountSchema, isoDateSchema } from "./common";

const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, { error: message })
    .optional()
    .transform((v) => (v ? v : null));

/** "Money received": who gave it, how much, what for and when. */
export const incomeInputSchema = z.object({
  amount: amountSchema,
  source: z
    .string({ error: "Enter who gave you the money" })
    .trim()
    .min(1, { error: "Enter who gave you the money" })
    .max(60, { error: "Keep the name to 60 characters" }),
  purpose: optionalText(60, "Keep what it was for to 60 characters"),
  note: optionalText(280, "Keep the note to 280 characters"),
  receivedOn: isoDateSchema,
});

export type IncomeInput = z.infer<typeof incomeInputSchema>;
