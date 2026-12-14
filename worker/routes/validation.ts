import { z } from "zod";
import { ACCOUNT_KINDS } from "../../shared/accounts";
import { CATEGORIES } from "../../shared/categories";
import { INTERVALS, MONTH_RE } from "../../shared/month";
import { MAX_LOAN_STEPS, stepsMonths } from "../../shared/loans";
import { isValidIsin } from "../../shared/portfolio";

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
  /** Null : montant pas encore connu (unique) ou variable (récurrent). */
  amountCents: z.number().int().nullable(),
  category: z.enum(CATEGORIES),
});

export const accountInput = z.object({
  name: z.string().trim().min(1).max(80),
  institution: z.string().trim().min(1).max(80),
  kind: z.enum(ACCOUNT_KINDS),
  balanceCents: z.number().int().optional(),
  trackDebits: z.boolean().optional(),
  color: z.string().max(20).nullable().optional(),
  position: z.number().int().optional(),
});
export const accountPatch = accountInput.omit({ balanceCents: true }).partial();
export const institutionPatch = z
  .object({
    name: z.string().trim().min(1).max(80),
    iconId: z.string().uuid().nullable(),
  })
  .partial();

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
export const recurringInput = recurringFields.refine(...lastDayRule);
export const recurringPatch = recurringFields.partial().refine(...lastDayRule);

export const oneOffInput = debitFields.extend({ accountId: z.string().uuid() }).refine(...lastDayRule);
export const entryPatch = debitFields
  .partial()
  .extend({ done: z.boolean().optional(), month: monthKey.optional() })
  .refine(...lastDayRule);

/** Caractéristiques d'un prêt amortissable. */
export const loanInput = z
  .object({
    principalCents: z.number().int().positive().max(100_000_000_00),
    /** Millièmes de pour cent : 0 à 30 %. */
    annualRateMilli: z.number().int().min(0).max(30_000),
    durationMonths: z.number().int().min(1).max(600),
    startMonth: monthKey,
    insuranceCents: z.number().int().min(0).default(0),
    /** Paliers à mensualité fixée (prêt lissé) ; la mensualité après le dernier palier est calculée. */
    steps: z
      .array(z.object({ months: z.number().int().min(1).max(599), paymentCents: z.number().int().positive().max(100_000_000_00) }))
      .max(MAX_LOAN_STEPS)
      .default([]),
  })
  .refine((l) => stepsMonths(l.steps) < l.durationMonths, {
    message: "Les paliers doivent laisser au moins une échéance après eux",
    path: ["steps"],
  });

/** Liquidités et versements d'un PEA / compte-titres. */
export const portfolioSettingsInput = z.object({
  cashCents: z.number().int().min(-100_000_000_00).max(100_000_000_00),
  contributionsCents: z.number().int().min(0).max(100_000_000_00).nullable(),
});

const MAX_MICROS = 10_000_000_000 * 1_000_000;

/** Une ligne de portefeuille : un cours automatique demande un symbole, un cours manuel un prix. */
export const positionInput = z
  .object({
    name: z.string().trim().min(1).max(120),
    isin: z
      .string()
      .trim()
      .toUpperCase()
      .transform((v) => v || null)
      .nullable()
      .refine((v) => v === null || isValidIsin(v), "ISIN invalide"),
    symbol: z
      .string()
      .trim()
      .toUpperCase()
      .max(24)
      .regex(/^[A-Z0-9.\-=^]*$/)
      .transform((v) => v || null)
      .nullable(),
    quantityMicros: z.number().int().positive().max(MAX_MICROS),
    unitCostMicros: z.number().int().min(0).max(MAX_MICROS),
    acquiredOn: z.iso.date().nullable(),
    priceSource: z.enum(["auto", "manual"]),
    priceMicros: z.number().int().min(0).max(MAX_MICROS).nullable(),
  })
  .refine((v) => v.priceSource === "manual" || v.symbol !== null, { message: "symbol required", path: ["symbol"] })
  .refine((v) => v.priceSource === "auto" || v.priceMicros !== null, { message: "price required", path: ["priceMicros"] });
