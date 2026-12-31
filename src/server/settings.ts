import { getCatalog, type Overrides } from "@/lib/catalog";
import { db } from "./db";
import { getUsdRub } from "./rate";

export async function getSettings(): Promise<Overrides & { manualRate?: number }> {
  const rows = await db.setting.findMany();
  const prices: Record<string, string> = {};
  let markup: number | undefined, manualRate: number | undefined;
  for (const { key, value } of rows) {
    if (key === "markup") markup = Number(value);
    else if (key === "rate") manualRate = Number(value);
    else if (key.startsWith("price:")) prices[key.slice(6)] = value;
  }
  return { markup, manualRate, prices };
}

export async function currentCatalog() {
  const s = await getSettings();
  const rate = s.manualRate ?? (await getUsdRub());
  return { rate, manual: s.manualRate !== undefined, settings: s, products: getCatalog(rate, s) };
}
