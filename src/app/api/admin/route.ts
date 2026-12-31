import { z } from "zod";
import { COSTS, getCatalog } from "@/lib/catalog";
import { isAdmin } from "@/server/admin";
import { db } from "@/server/db";
import { ApiError, authenticate, handle } from "@/server/http";
import { currentCatalog, getSettings } from "@/server/settings";
import { transition } from "@/server/status";

/** Права проверяются на сервере при КАЖДОМ запросе; скрытая вкладка защитой не является. */
async function requireAdmin(req: Request) {
  const user = await authenticate(req);
  if (!(await isAdmin(user.id, user.username))) throw new ApiError(403, "Нет доступа");
}

async function overview() {
  const { rate, manual, settings, products } = await currentCatalog();
  const [done, total, users, manualQueue, recent, unmatched] = await Promise.all([
    db.order.findMany({ where: { status: "completed" }, select: { priceUsd: true, kind: true, quantity: true } }),
    db.order.count(),
    db.user.count(),
    db.fulfillment.findMany({ where: { state: "manual" }, include: { order: true }, take: 20 }),
    db.order.findMany({ orderBy: { createdAt: "desc" }, take: 15 }),
    db.payment.findMany({ where: { orderId: null }, orderBy: { createdAt: "desc" }, take: 10 }),
  ]);
  return {
    rate, manual, markup: settings.markup ?? 0,
    stats: { users, total, completed: done.length, revenueUsd: done.reduce((s, o) => s + Number(o.priceUsd), 0).toFixed(2) },
    products: products.map((p) => ({ sku: p.sku, title: p.title, usd: p.usd, rub: p.rub, base: settings.prices?.[p.sku] ?? null, cost: COSTS[p.sku] })),
    queue: manualQueue.map((f) => ({ id: f.orderId, recipient: f.order.recipient, error: f.lastError })),
    recent: recent.map((o) => ({ id: o.id, recipient: o.recipient, status: o.status, priceUsd: o.priceUsd })),
    unmatched: unmatched.map((p) => ({ method: p.method, txHash: p.txHash })),
  };
}
export type AdminOverview = Awaited<ReturnType<typeof overview>>;

export const GET = handle(async (req) => { await requireAdmin(req); return overview(); });

const usd = z.string().regex(/^\d{1,4}(\.\d{1,2})?$/);
const action = z.discriminatedUnion("type", [
  z.object({ type: z.literal("markup"), value: z.number().min(-50).max(200) }),
  z.object({ type: z.literal("rate"), value: z.number().min(20).max(500).nullable() }),
  z.object({ type: z.literal("price"), sku: z.string(), value: usd.nullable() }),
  z.object({ type: z.literal("retry"), orderId: z.string() }),
  z.object({ type: z.literal("refunded"), orderId: z.string() }),
]);

async function save(key: string, value: string | null) {
  if (value === null) await db.setting.deleteMany({ where: { key } });
  else await db.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
}

/** Не даём случайно продавать дешевле закупки. */
async function assertAboveCost(markup?: number, price?: [string, string | null]) {
  const s = await getSettings();
  const prices = { ...s.prices };
  if (price) { if (price[1] === null) delete prices[price[0]]; else prices[price[0]] = price[1]; }
  const bad = getCatalog(null, { markup: markup ?? s.markup, prices }).find((p) => Number(p.usd) <= Number(COSTS[p.sku]));
  if (bad) throw new ApiError(400, `${bad.title}: цена $${bad.usd} не выше закупки $${COSTS[bad.sku]}`);
}

export const POST = handle(async (req) => {
  await requireAdmin(req);
  const parsed = action.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new ApiError(400, "Некорректное значение");
  const a = parsed.data;
  if (a.type === "markup") {
    await assertAboveCost(a.value);
    await save("markup", String(a.value));
  } else if (a.type === "rate") {
    await save("rate", a.value === null ? null : String(a.value));
  } else if (a.type === "price") {
    if (!(a.sku in COSTS)) throw new ApiError(400, "Неизвестный тариф");
    await assertAboveCost(undefined, [a.sku, a.value]);
    await save(`price:${a.sku}`, a.value);
  } else if (a.type === "retry") {
    await db.fulfillment.updateMany({
      where: { orderId: a.orderId, state: "manual" },
      data: { state: "queued", attempts: 0, nextAttemptAt: new Date() },
    });
  } else {
    const { count } = await db.fulfillment.updateMany({ where: { orderId: a.orderId, state: "manual" }, data: { state: "refunded" } });
    if (count) await db.$transaction((tx) => transition(tx, a.orderId, ["delivering"], "failed"));
  }
  return overview();
});
