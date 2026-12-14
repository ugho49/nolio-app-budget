ALTER TABLE "month_entries" DROP CONSTRAINT "month_entries_icon_id_icons_id_fk";
--> statement-breakpoint
ALTER TABLE "recurring_debits" DROP CONSTRAINT "recurring_debits_icon_id_icons_id_fk";
--> statement-breakpoint
ALTER TABLE "month_entries" DROP COLUMN "icon_id";--> statement-breakpoint
ALTER TABLE "month_entries" DROP COLUMN "brand_icon";--> statement-breakpoint
ALTER TABLE "recurring_debits" DROP COLUMN "icon_id";--> statement-breakpoint
ALTER TABLE "recurring_debits" DROP COLUMN "brand_icon";