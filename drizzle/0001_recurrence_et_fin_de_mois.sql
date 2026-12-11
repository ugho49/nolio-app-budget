ALTER TABLE "month_entries" ADD COLUMN "last_day" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "recurring_debits" ADD COLUMN "last_day" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "recurring_debits" ADD COLUMN "interval_months" smallint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "recurring_debits" ADD COLUMN "start_month" text DEFAULT to_char(now() at time zone 'Europe/Paris', 'YYYY-MM') NOT NULL;--> statement-breakpoint
-- Les modèles existants démarrent au mois de leur création (ils sont mensuels, donc rien ne change pour eux).
UPDATE "recurring_debits" SET "start_month" = to_char("created_at" at time zone 'Europe/Paris', 'YYYY-MM');
