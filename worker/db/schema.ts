import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import type { LoanStep } from "../../shared/loans";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const cents = (name: string) => bigint(name, { mode: "number" });

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  googleSub: text("google_sub").notNull().unique(),
  email: text("email").notNull(),
  name: text("name"),
  avatarUrl: text("avatar_url"),
  timeZone: text("time_zone").notNull().default("Europe/Paris"),
  createdAt: createdAt(),
});

export const sessions = pgTable(
  "sessions",
  {
    /** SHA-256 du jeton envoyé dans le cookie : le jeton brut n'est jamais stocké. */
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** Icône envoyée par l'utilisateur ; l'image elle-même est dans R2 (clé `icons/<userId>/<id>`). */
export const icons = pgTable(
  "icons",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("icons_user_idx").on(t.userId)],
);

/** Icône perso facultative d'un établissement ; sans elle, l'UI devine le logo de la banque. */
const iconId = () => uuid("icon_id").references(() => icons.id, { onDelete: "set null" });

/** Établissement (banque, courtier…) qui regroupe des comptes ; porte le nom et l'icône affichés une seule fois. */
export const institutions = pgTable(
  "institutions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    iconId: iconId(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("institutions_user_name_uq").on(t.userId, t.name)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    /** checking | savings | life_insurance | pea | brokerage | crypto | real_estate | loan | other */
    kind: text("kind").notNull(),
    /** Pour un prêt : capital restant dû, en positif. */
    balanceCents: cents("balance_cents").notNull().default(0),
    balanceUpdatedAt: timestamp("balance_updated_at", { withTimezone: true }),
    /** Compte avec suivi mensuel des prélèvements (l'ancienne note Keep). */
    trackDebits: boolean("track_debits").notNull().default(false),
    color: text("color"),
    position: integer("position").notNull().default(0),
    /** Réservé à une future synchro par agrégateur bancaire (Powens, Tink...). */
    externalProvider: text("external_provider"),
    externalId: text("external_id"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("accounts_user_idx").on(t.userId), index("accounts_institution_idx").on(t.institutionId)],
);

export const balanceSnapshots = pgTable(
  "balance_snapshots",
  {
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    balanceCents: cents("balance_cents").notNull(),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.date] }), index("snapshots_user_date_idx").on(t.userId, t.date)],
);

/** Caractéristiques d'un prêt (compte de type loan) : son capital restant dû se calcule chaque mois. */
export const loans = pgTable("loans", {
  accountId: uuid("account_id")
    .primaryKey()
    .references(() => accounts.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  principalCents: cents("principal_cents").notNull(),
  /** Taux nominal annuel en millièmes de pour cent (3,45 % → 3450). */
  annualRateMilli: integer("annual_rate_milli").notNull(),
  durationMonths: smallint("duration_months").notNull(),
  /** Mois de la première échéance (YYYY-MM). */
  startMonth: text("start_month").notNull(),
  /** Assurance emprunteur par mois. */
  insuranceCents: cents("insurance_cents").notNull().default(0),
  /** Paliers à mensualité fixée (prêt lissé) ; vide pour un prêt à mensualités constantes. */
  steps: jsonb("steps").$type<LoanStep[]>().notNull().default([]),
  createdAt: createdAt(),
});

/** Réglages d'un portefeuille (PEA, compte-titres) : liquidités et versements. */
export const portfolios = pgTable("portfolios", {
  accountId: uuid("account_id")
    .primaryKey()
    .references(() => accounts.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  cashCents: cents("cash_cents").notNull().default(0),
  /** Total des versements ; null = non renseigné. */
  contributionsCents: cents("contributions_cents"),
  createdAt: createdAt(),
});

/** Ligne d'un portefeuille. Quantités et cours en millionièmes (entiers) : 687,58 € → 687580000. */
const micros = (name: string) => bigint(name, { mode: "number" });

export const positions = pgTable(
  "positions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    isin: text("isin"),
    /** Ticker Yahoo Finance (CW8.PA…) ; null = cours saisi à la main. */
    symbol: text("symbol"),
    quantityMicros: micros("quantity_micros").notNull(),
    /** Prix de revient unitaire, frais inclus. */
    unitCostMicros: micros("unit_cost_micros").notNull(),
    acquiredOn: date("acquired_on", { mode: "string" }),
    /** auto | manual */
    priceSource: text("price_source").notNull().default("auto"),
    priceMicros: micros("price_micros"),
    previousCloseMicros: micros("previous_close_micros"),
    /** Heure du cours (celle de la place de cotation pour un cours automatique). */
    priceAt: timestamp("price_at", { withTimezone: true }),
    /** Dernière interrogation de la source de cours, pour ne la rappeler qu'une fois le cache expiré. */
    priceCheckedAt: timestamp("price_checked_at", { withTimezone: true }),
    /** Devise de cotation d'origine (le cours stocké est toujours converti en euros). */
    currency: text("currency").notNull().default("EUR"),
    createdAt: createdAt(),
  },
  (t) => [index("positions_account_idx").on(t.accountId), index("positions_user_symbol_idx").on(t.userId, t.symbol)],
);

/** Modèle de prélèvement récurrent ("15 - Orange - 29€"), tous les intervalMonths mois à partir de startMonth. */
export const recurringDebits = pgTable(
  "recurring_debits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    /** Petite ligne de détail facultative, affichée sous le libellé. */
    note: text("note"),
    dayOfMonth: smallint("day_of_month"),
    /** Tombe le dernier jour du mois, quel qu'il soit (dayOfMonth est alors null). */
    lastDay: boolean("last_day").notNull().default(false),
    /** Null : montant variable, renseigné chaque mois sur la ligne du mois. */
    amountCents: cents("amount_cents"),
    category: text("category").notNull().default("autre"),
    /** 1 = tous les mois, 3 = tous les trimestres, 12 = tous les ans... */
    intervalMonths: smallint("interval_months").notNull().default(1),
    /** Mois de la première échéance (YYYY-MM). */
    startMonth: text("start_month")
      .notNull()
      .default(sql`to_char(now() at time zone 'Europe/Paris', 'YYYY-MM')`),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index("recurring_account_idx").on(t.accountId)],
);

/** Les comptes dont la liste du mois a déjà été générée à partir des modèles. */
export const monthOpenings = pgTable(
  "month_openings",
  {
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    month: text("month").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.month] })],
);

/** Une ligne de la liste du mois : récurrente (issue d'un modèle) ou ponctuelle. */
export const monthEntries = pgTable(
  "month_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    month: text("month").notNull(),
    recurringId: uuid("recurring_id").references(() => recurringDebits.id, { onDelete: "set null" }),
    label: text("label").notNull(),
    /** Petite ligne de détail facultative, affichée sous le libellé. */
    note: text("note"),
    dayOfMonth: smallint("day_of_month"),
    lastDay: boolean("last_day").notNull().default(false),
    /** Null : montant pas encore connu, compté 0 dans les totaux. */
    amountCents: cents("amount_cents"),
    category: text("category").notNull().default("autre"),
    /** recurring | one_off */
    kind: text("kind").notNull(),
    doneAt: timestamp("done_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("entries_user_month_idx").on(t.userId, t.month),
    uniqueIndex("entries_recurring_month_uq")
      .on(t.recurringId, t.month)
      .where(sql`${t.recurringId} is not null`),
  ],
);

/**
 * Abonnement Web Push d'un appareil (PWA installée) : reçoit une notification à la clôture des PEA.
 * Un endpoint identifie un navigateur ; s'y reconnecter avec un autre compte le réattribue.
 */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    /** Clé publique ECDH du navigateur et secret d'authentification (base64url), pour chiffrer le message. */
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("push_subscriptions_user_idx").on(t.userId)],
);
