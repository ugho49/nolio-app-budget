import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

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

/** Icône perso facultative ; sans elle, l'UI devine la marque (banque, marchand) ou prend la catégorie. */
const iconId = () => uuid("icon_id").references(() => icons.id, { onDelete: "set null" });

export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    institution: text("institution").notNull(),
    /** checking | savings | life_insurance | pea | brokerage | crypto | real_estate | loan | other */
    kind: text("kind").notNull(),
    /** Pour un prêt : capital restant dû, en positif. */
    balanceCents: cents("balance_cents").notNull().default(0),
    balanceUpdatedAt: timestamp("balance_updated_at", { withTimezone: true }),
    /** Compte avec suivi mensuel des prélèvements (l'ancienne note Keep). */
    trackDebits: boolean("track_debits").notNull().default(false),
    color: text("color"),
    iconId: iconId(),
    position: integer("position").notNull().default(0),
    /** Réservé à une future synchro par agrégateur bancaire (Powens, Tink...). */
    externalProvider: text("external_provider"),
    externalId: text("external_id"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("accounts_user_idx").on(t.userId)],
);

/**
 * Virement interne (catégorie « virement ») : compte de l'utilisateur qui reçoit l'argent.
 * Facultatif : null = vers un compte hors Nolio. Ces lignes ne comptent pas dans le total du mois.
 */
const transferAccountId = () => uuid("transfer_account_id").references(() => accounts.id, { onDelete: "set null" });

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
    amountCents: cents("amount_cents").notNull(),
    category: text("category").notNull().default("autre"),
    iconId: iconId(),
    transferAccountId: transferAccountId(),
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
    amountCents: cents("amount_cents").notNull(),
    category: text("category").notNull().default("autre"),
    iconId: iconId(),
    transferAccountId: transferAccountId(),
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
