/** Бот-лаунчер + фоновый воркер (истечение заказов, выдача, уведомления). Запускать ОДИН экземпляр. */
import { Bot, GrammyError, InlineKeyboard } from "grammy";
import { STATUS_LABELS, type Status } from "@/lib/status";
import { db } from "@/server/db";
import { allAdminIds, isAdmin } from "@/server/admin";
import { env } from "@/server/env";
import { createFulfillmentService } from "@/server/fulfillment";
import { confirmDelivery, confirmPayment, rejectPayment } from "@/server/manual";
import { expireDueOrders } from "@/server/orders";
import { transition } from "@/server/status";

const bot = new Bot(env("BOT_TOKEN"));
// На Railway домен подставляется сам
const domain = process.env.RAILWAY_PUBLIC_DOMAIN;
const webAppUrl = process.env.WEBAPP_URL || (domain ? `https://${domain}` : env("WEBAPP_URL"));
const fulfillment = createFulfillmentService();
const openShop = () => new InlineKeyboard().webApp("⭐ Открыть магазин", webAppUrl);

bot.command("start", async (ctx) => {
  if (ctx.chat.type !== "private" || !ctx.from) return;
  const id = String(ctx.from.id);
  const source = ctx.match.trim().slice(0, 64) || null;
  const data = { username: ctx.from.username ?? null, firstName: ctx.from.first_name };
  const user = await db.user.upsert({ where: { id }, create: { id, ...data, source }, update: data });
  if (source && !user.source) await db.user.update({ where: { id }, data: { source } });
  await isAdmin(id, ctx.from.username); // закрепляет админа по нику при первом /start
  await ctx.reply("Telegram Stars и Premium по @username, оплата в USDT и USDC.", { reply_markup: openShop() });
});

const admin = bot.filter(async (ctx) => !!ctx.from && isAdmin(String(ctx.from.id), ctx.from.username));

admin.command("queue", async (ctx) => {
  const items = await db.fulfillment.findMany({ where: { state: "manual" }, include: { order: true }, take: 20 });
  await ctx.reply(
    items.map((f) => `${f.orderId} @${f.order.recipient} ${f.order.kind} ${f.order.quantity}: ${f.lastError}`).join("\n")
      || "Очередь ручной обработки пуста",
  );
});

admin.command("retry", async (ctx) => {
  const { count } = await db.fulfillment.updateMany({
    where: { orderId: ctx.match.trim(), state: "manual" },
    data: { state: "queued", attempts: 0, nextAttemptAt: new Date() },
  });
  await ctx.reply(count ? "Поставлен в очередь" : "Не найден в очереди");
});

admin.command("refunded", async (ctx) => {
  const orderId = ctx.match.trim();
  const { count } = await db.fulfillment.updateMany({
    where: { orderId, state: "manual" }, data: { state: "refunded" },
  });
  if (count) await db.$transaction((tx) => transition(tx, orderId, ["delivering"], "failed"));
  await ctx.reply(count ? "Отмечен как возвращённый" : "Не найден в очереди");
});

admin.on("callback_query:data", async (ctx) => {
  const [action, id] = ctx.callbackQuery.data.split(":");
  const handlers = {
    paid: [confirmPayment, "✅ Оплата подтверждена"],
    nopay: [rejectPayment, "❌ Отмечено: денег нет"],
    sent: [confirmDelivery, "✅ Заказ выполнен"],
  } as const;
  const h = handlers[action as keyof typeof handlers];
  if (!h || !id) return ctx.answerCallbackQuery();
  const ok = await h[0](id);
  await ctx.answerCallbackQuery(ok ? h[1] : "Уже обработано");
  if (ok) await ctx.editMessageText(`${ctx.callbackQuery.message?.text ?? ""}\n\n${h[1]}`);
});

async function flushNotifications() {
  const batch = await db.notification.findMany({
    where: { sentAt: null, attempts: { lt: 5 }, nextAttemptAt: { lte: new Date() } },
    include: { order: true }, orderBy: { createdAt: "asc" }, take: 20,
  });
  for (const n of batch) {
    const o = n.order;
    const what = o.kind === "STARS" ? `${o.quantity} Stars` : `Premium ${o.quantity} мес.`;
    try {
      await bot.api.sendMessage(
        o.userId,
        `Заказ ${o.id.slice(-6)}: ${what} для @${o.recipient}\nСтатус: ${STATUS_LABELS[n.status as Status]}`,
        { reply_markup: openShop() },
      );
      await db.notification.update({ where: { id: n.id }, data: { sentAt: new Date() } });
    } catch (e) {
      // 403: пользователь не разрешил боту писать — повторять бессмысленно
      const blocked = e instanceof GrammyError && e.error_code === 403;
      await db.notification.update({
        where: { id: n.id },
        data: { attempts: blocked ? 5 : { increment: 1 }, nextAttemptAt: new Date(Date.now() + 30_000) },
      });
    }
  }
}

async function flushAlerts() {
  const admins = await allAdminIds();
  if (!admins.length) return;
  for (const a of await db.adminAlert.findMany({ where: { sentAt: null }, orderBy: { createdAt: "asc" }, take: 10 })) {
    const keyboard = a.action === "payment"
      ? new InlineKeyboard().text("✅ Деньги пришли", `paid:${a.orderId}`).text("❌ Не пришли", `nopay:${a.orderId}`)
      : a.action === "delivery" ? new InlineKeyboard().text("✅ Отправил", `sent:${a.orderId}`) : undefined;
    const sent = await Promise.allSettled(admins.map((id) => bot.api.sendMessage(id, a.text, { reply_markup: keyboard })));
    if (sent.some((r) => r.status === "fulfilled"))
      await db.adminAlert.update({ where: { id: a.id }, data: { sentAt: new Date() } });
  }
}

let stopping = false;
async function workerLoop() {
  while (!stopping) {
    for (const job of [expireDueOrders, () => fulfillment.processDue(), flushNotifications, flushAlerts]) {
      try { await job(); } catch (e) { console.error("worker:", e); }
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
}

bot.catch((e) => console.error("bot:", e.error));
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, () => { stopping = true; void bot.stop(); });

await bot.api.setChatMenuButton({ menu_button: { type: "web_app", text: "Магазин", web_app: { url: webAppUrl } } });
void workerLoop();
await bot.start();
