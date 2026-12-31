/**
 * ЕДИНСТВЕННОЕ место с тарифами.
 *   cost: за сколько вы покупаете на Fragment (USD), покупателю не отдаётся
 *   usd:  ваша цена продажи (USD). Рубли считаются из неё по текущему курсу.
 * Цены продажи подобраны 29.12.2026 при курсе ЦБ 82.081 ₽ чуть ниже рыночных.
 */
export const MARKUP_PERCENT = 0; // общая добавка ко всем ценам продажи, %

export const STARS_PACKAGES: ReadonlyArray<{ stars: number; cost: string; usd: string }> = [
  { stars: 50, cost: "0.75", usd: "0.91" }, // 75 ₽
  { stars: 75, cost: "1.12", usd: "1.34" }, // 110 ₽
  { stars: 100, cost: "1.50", usd: "1.76" }, // 145 ₽
  { stars: 150, cost: "2.25", usd: "2.68" }, // 220 ₽
  { stars: 250, cost: "3.75", usd: "4.50" }, // 370 ₽
  { stars: 350, cost: "5.25", usd: "6.33" }, // 520 ₽
  { stars: 500, cost: "7.50", usd: "9.01" }, // 740 ₽
  { stars: 750, cost: "11.25", usd: "13.52" }, // 1110 ₽
  { stars: 1000, cost: "15.00", usd: "18.27" }, // 1500 ₽
  { stars: 1500, cost: "22.50", usd: "27.16" }, // 2230 ₽
  // Пакеты больше 1500 на скриншоте обрезаны: добавьте их сюда.
];

export const PREMIUM_PLANS: ReadonlyArray<{ months: 3 | 6 | 12; cost: string; usd: string }> = [
  { months: 3, cost: "11.99", usd: "13.88" }, // 1140 ₽
  { months: 6, cost: "15.99", usd: "18.15" }, // 1490 ₽
  { months: 12, cost: "28.99", usd: "32.28" }, // 2650 ₽
];
