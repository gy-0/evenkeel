import { ArrowDownLeft, ArrowLeftRight, Banknote, Car, Circle, Clapperboard, HeartPulse, House, Landmark, Plane, Receipt, ShoppingBag, Sparkles, Utensils, Wrench, Zap, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** One fixed glyph per spending category, so food reads as food on every screen. */
const ICONS: Record<string, LucideIcon> = {
  FOOD_AND_DRINK: Utensils, GENERAL_MERCHANDISE: ShoppingBag, TRANSPORTATION: Car, TRAVEL: Plane, RENT_AND_UTILITIES: Zap,
  HOME_IMPROVEMENT: House, ENTERTAINMENT: Clapperboard, MEDICAL: HeartPulse, PERSONAL_CARE: Sparkles, GENERAL_SERVICES: Wrench,
  GOVERNMENT_AND_NON_PROFIT: Landmark, LOAN_PAYMENTS: Landmark, BANK_FEES: Receipt, INCOME: Banknote,
  TRANSFER_IN: ArrowDownLeft, TRANSFER_OUT: ArrowLeftRight,
};

export default function CategoryIcon({ category, className }: { category: string | null | undefined; className?: string }) {
  const Icon = ICONS[category ?? ""] ?? Circle;
  return <Icon aria-hidden="true" strokeWidth={1.75} className={cn("size-3.5 shrink-0", className)} />;
}
