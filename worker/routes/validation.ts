import { z } from "zod";
import { ACCOUNT_KINDS } from "../../shared/accounts";
import { CATEGORIES } from "../../shared/categories";
import { INTERVALS, MONTH_RE } from "../../shared/month";

export const monthKey = z.string().regex(MONTH_RE);

/** « Dernier jour du mois » remplace le jour : les deux ensemble n'ont pas de sens. */
const lastDayRule: [
  (v: { dayOfMonth?: number | null; lastDay?: boolean }) => boolean,
  { message: string; path: string[] },
] = [
  (v) => !(v.lastDay && v.dayOfMonth != null),
  { message: "dayOfMonth must be null when lastDay is true", path: ["dayOfMonth"] },
];

const debitFields = z.object({
  label: z.string().trim().min(1).max(120),
  /** Chaîne vide = pas de détail. */
  note: z
    .string()
    .trim()
    .max(140)
    .transform((v) => v || null)
    .nullable()
    .optional(),
  dayOfMonth: z.number().int().min(1).max(31).nullable(),
  lastDay: z.boolean().optional(),
  amountCents: z.number().int(),
  category: z.enum(CATEGORIES),
  iconId: z.string().uuid().nullable().optional(),
  /** Virement interne : compte de l'utilisateur qui reçoit l'argent. */
  transferAccountId: z.string().uuid().nullable().optional(),
});

/** Un compte destinataire n'a de sens que pour un virement interne. */
const transferRule: [
  (v: { category?: string; transferAccountId?: string | null }) => boolean,
  { message: string; path: string[] },
] = [
  (v) => !v.transferAccountId || v.category === undefined || v.category === "virement",
  { message: "transferAccountId requires category virement", path: ["transferAccountId"] },
];

export const accountInput = z.object({
  name: z.string().trim().min(1).max(80),
  institution: z.string().trim().min(1).max(80),
  kind: z.enum(ACCOUNT_KINDS),
  balanceCents: z.number().int().optional(),
  trackDebits: z.boolean().optional(),
  color: z.string().max(20).nullable().optional(),
  iconId: z.string().uuid().nullable().optional(),
  position: z.number().int().optional(),
});
export const accountPatch = accountInput.omit({ balanceCents: true }).partial();
/** Nouvel ordre d'affichage : ids des comptes, du premier au dernier. */
export const accountOrder = z.object({ ids: z.array(z.string().uuid()).min(1).max(200) });

const recurringFields = debitFields.extend({
  intervalMonths: z
    .number()
    .int()
    .refine((n) => (INTERVALS as readonly number[]).includes(n))
    .optional(),
  startMonth: monthKey.optional(),
  active: z.boolean().optional(),
});
export const recurringInput = recurringFields.refine(...lastDayRule).refine(...transferRule);
export const recurringPatch = recurringFields.partial().refine(...lastDayRule).refine(...transferRule);

export const oneOffInput = debitFields
  .extend({ accountId: z.string().uuid() })
  .refine(...lastDayRule)
  .refine(...transferRule);
export const entryPatch = debitFields
  .partial()
  .extend({ done: z.boolean().optional(), month: monthKey.optional() })
  .refine(...lastDayRule)
  .refine(...transferRule);
