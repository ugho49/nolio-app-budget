-- « Téléphone & internet » devient deux catégories : les box et abonnements fibre passent en « internet ».
UPDATE "recurring_debits" SET "category" = 'internet'
  WHERE "category" = 'telephonie'
    AND "label" ~* '\m(internet|fibre|box|livebox|freebox|bbox|adsl|vdsl|starlink|wifi)\M';--> statement-breakpoint
UPDATE "month_entries" SET "category" = 'internet'
  WHERE "category" = 'telephonie'
    AND "label" ~* '\m(internet|fibre|box|livebox|freebox|bbox|adsl|vdsl|starlink|wifi)\M';
