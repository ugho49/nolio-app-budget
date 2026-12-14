ALTER TABLE "month_entries" ALTER COLUMN "amount_cents" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "recurring_debits" ALTER COLUMN "amount_cents" DROP NOT NULL;