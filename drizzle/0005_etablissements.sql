CREATE TABLE "institutions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"icon_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "institutions" ADD CONSTRAINT "institutions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "institutions" ADD CONSTRAINT "institutions_icon_id_icons_id_fk" FOREIGN KEY ("icon_id") REFERENCES "public"."icons"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "institutions_user_name_uq" ON "institutions" USING btree ("user_id","name");--> statement-breakpoint
-- Un établissement par nom distinct ; il reprend la première icône perso posée sur un de ses comptes.
INSERT INTO "institutions" ("user_id", "name", "icon_id", "created_at")
SELECT "user_id",
       btrim("institution"),
       (array_agg("icon_id" ORDER BY "position", "created_at") FILTER (WHERE "icon_id" IS NOT NULL))[1],
       min("created_at")
FROM "accounts"
GROUP BY "user_id", btrim("institution");--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "institution_id" uuid;--> statement-breakpoint
UPDATE "accounts" AS a SET "institution_id" = i."id"
FROM "institutions" AS i
WHERE i."user_id" = a."user_id" AND i."name" = btrim(a."institution");--> statement-breakpoint
ALTER TABLE "accounts" ALTER COLUMN "institution_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "accounts_institution_idx" ON "accounts" USING btree ("institution_id");--> statement-breakpoint
ALTER TABLE "accounts" DROP CONSTRAINT "accounts_icon_id_icons_id_fk";--> statement-breakpoint
ALTER TABLE "accounts" DROP COLUMN "institution";--> statement-breakpoint
ALTER TABLE "accounts" DROP COLUMN "icon_id";
