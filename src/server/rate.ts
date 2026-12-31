/** Курс USD/RUB (ЦБ РФ), проверяется раз в минуту. */
const URL_RATE = process.env.RATE_URL || "https://www.cbr-xml-daily.ru/daily_json.js";
const TTL = 60_000;
const MAX_STALE = 72 * 60 * 60_000;

let cache: { rate: number; at: number } | null = null;
let triedAt = 0;

export async function getUsdRub(): Promise<number | null> {
  const now = Date.now();
  if ((!cache || now - cache.at > TTL) && now - triedAt > 20_000) {
    triedAt = now;
    try {
      const res = await fetch(URL_RATE, { cache: "no-store", signal: AbortSignal.timeout(5000) });
      const rate = Number(((await res.json()) as { Valute: { USD: { Value: number } } }).Valute.USD.Value);
      if (!res.ok || !(rate > 20 && rate < 500)) throw new Error(`bad rate ${rate}`);
      cache = { rate, at: now };
    } catch (e) {
      console.error("rate:", e);
    }
  }
  // Слишком старый курс не показываем: лучше только доллары
  return cache && now - cache.at < MAX_STALE ? cache.rate : null;
}
