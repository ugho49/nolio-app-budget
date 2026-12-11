import {
  Car,
  Coins,
  HeartPulse,
  Home,
  Landmark,
  MoreHorizontal,
  PiggyBank,
  Popcorn,
  Repeat,
  ShieldCheck,
  ShoppingBag,
  UtensilsCrossed,
  Zap,
} from "lucide-react";
import type { Category } from "../../shared/categories";

const ICONS: Record<Category, typeof Home> = {
  logement: Home,
  alimentation: UtensilsCrossed,
  transport: Car,
  abonnements: Repeat,
  energie: Zap,
  assurance: ShieldCheck,
  sante: HeartPulse,
  loisirs: Popcorn,
  shopping: ShoppingBag,
  impots: Landmark,
  epargne: PiggyBank,
  autre: MoreHorizontal,
};

export function CategoryIcon({ category, className = "" }: { category: Category | string; className?: string }) {
  const Icon = ICONS[category as Category] ?? Coins;
  return (
    <span className={`grid size-10 shrink-0 place-items-center rounded-2xl bg-mint-100 text-forest ${className}`}>
      <Icon className="size-5" strokeWidth={2} />
    </span>
  );
}
