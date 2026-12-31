import { MARKUP_PERCENT, PREMIUM_PLANS, STARS_PACKAGES } from "@/config/pricing";
import { formatUnits, parseUnits } from "./money";

export interface Product {
  sku: string;
  kind: "STARS" | "PREMIUM";
  quantity: number; // звёзды или месяцы
  title: string;
  usd: string;
  rub: number | null; // null, пока курс недоступен
}

export function withMarkup(usd: string, percent: number = MARKUP_PERCENT): string {
  const cents = parseUnits(usd, 2);
  const bps = BigInt(Math.round(percent * 100));
  return formatUnits((cents * (10_000n + bps) + 9_999n) / 10_000n, 2);
}

/** Рубли: по курсу и всегда вверх до кратного 5. Считаем в целых, чтобы не ловить ошибки float. */
export function toRub(usd: string, rate: number): number {
  const units = parseUnits(usd, 2) * BigInt(Math.round(rate * 10_000)); // миллионные доли рубля
  return Number((units + 4_999_999n) / 5_000_000n) * 5;
}

export interface Overrides { markup?: number; prices?: Record<string, string> }

export const COSTS: Record<string, string> = Object.fromEntries([
  ...STARS_PACKAGES.map((p) => [`stars_${p.stars}`, p.cost]),
  ...PREMIUM_PLANS.map((p) => [`premium_${p.months}`, p.cost]),
]);

export function getCatalog(rate: number | null = null, o: Overrides = {}): Product[] {
  const price = (sku: string, base: string) => {
    const usd = withMarkup(o.prices?.[sku] ?? base, o.markup ?? MARKUP_PERCENT);
    return { usd, rub: rate === null ? null : toRub(usd, rate) };
  };
  return [
    ...STARS_PACKAGES.map((p): Product => ({
      sku: `stars_${p.stars}`, kind: "STARS", quantity: p.stars, title: `${p.stars} Stars`, ...price(`stars_${p.stars}`, p.usd),
    })),
    ...PREMIUM_PLANS.map((p): Product => ({
      sku: `premium_${p.months}`, kind: "PREMIUM", quantity: p.months, title: `Premium на ${p.months} мес.`, ...price(`premium_${p.months}`, p.usd),
    })),
  ];
}
