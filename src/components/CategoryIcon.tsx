import {
  ArrowLeftRight,
  Baby,
  Building,
  Car,
  CreditCard,
  Dumbbell,
  Gift,
  GraduationCap,
  HandCoins,
  PawPrint,
  Plane,
  Shirt,
  ShoppingBasket,
  Smartphone,
  Sparkles,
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
  Wifi,
  Zap,
} from "lucide-react";
import type { Category } from "../../shared/categories";

const ICONS: Record<Category, typeof Home> = {
  logement: Home,
  charges: Building,
  alimentation: ShoppingBasket,
  restaurants: UtensilsCrossed,
  transport: Car,
  abonnements: Repeat,
  telephonie: Smartphone,
  internet: Wifi,
  energie: Zap,
  assurance: ShieldCheck,
  sante: HeartPulse,
  sport: Dumbbell,
  loisirs: Popcorn,
  voyages: Plane,
  shopping: ShoppingBag,
  vetements: Shirt,
  beaute: Sparkles,
  enfants: Baby,
  animaux: PawPrint,
  education: GraduationCap,
  cadeaux: Gift,
  frais_bancaires: CreditCard,
  credit: HandCoins,
  impots: Landmark,
  epargne: PiggyBank,
  virement: ArrowLeftRight,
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
