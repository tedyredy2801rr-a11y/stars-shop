import { Prisma, type Order } from "@prisma/client";
import { getMethod } from "@/config/payments";
import { formatUnits } from "@/lib/money";
import { db } from "../db";
import { transition } from "../status";
import type { PaymentEvent } from "./provider";

const EVM = new Set(["USDT_ETH", "USDT_POL", "USDT_BSC", "USDC_ETH", "USDC_BASE", "USDC_POL"]);
const same = (method: string, a: string, b: string) =>
  EVM.has(method) ? a.toLowerCase() === b.toLowerCase() : a === b;

export type ApplyResult = "updated" | "duplicate" | "unmatched" | "ignored";

async function findOrder(tx: Prisma.TransactionClient, e: PaymentEvent): Promise<Order | null> {
  if (e.orderId) return tx.order.findFirst({ where: { id: e.orderId, method: e.method } });
  if (e.memo) {
    const byMemo = await tx.order.findFirst({ where: { memo: e.memo.trim(), method: e.method } });
    if (byMemo) return byMemo;
  }
  const byAmount = await tx.order.findUnique({ where: { amountKey: `${e.method}:${BigInt(e.amount)}` } });
  // Перевод, сделанный до создания заказа, не может быть его оплатой (сумма могла освободиться и достаться заново)
  return byAmount && e.blockTime * 1000 >= byAmount.createdAt.getTime() - 120_000 ? byAmount : null;
}

/** Идемпотентно по (method, txHash): повторный вебхук не меняет ничего дважды. */
export async function applyPayment(e: PaymentEvent): Promise<ApplyResult> {
  const method = getMethod(e.method)!;
  const txHash = EVM.has(e.method) ? e.txHash.toLowerCase() : e.txHash;
  const amount = BigInt(e.amount).toString();

  return db.$transaction(async (tx) => {
    // Блокировка на транзакцию: параллельные доставки одного tx выполняются по очереди
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${e.method}:${txHash}`}))`;
    const seen = await tx.payment.findUnique({ where: { method_txHash: { method: e.method, txHash } } });
    let order = seen?.orderId
      ? await tx.order.findUnique({ where: { id: seen.orderId } })
      : seen ? null : await findOrder(tx, e);

    if (seen && !order) return "duplicate";
    if (seen && seen.confirmations >= e.confirmations) return "duplicate";

    if (order) {
      // Сериализуем разные транзакции по одному заказу и читаем свежий статус
      await tx.$executeRaw`SELECT 1 FROM "Order" WHERE id = ${order.id} FOR UPDATE`;
      order = await tx.order.findUniqueOrThrow({ where: { id: order.id } });
    }

    const alert = (text: string) => tx.adminAlert.create({ data: { text: `${text}\n${method.label} tx ${txHash}` } });
    const human = formatUnits(BigInt(amount), method.decimals);

    if (order && (!same(e.method, e.to, order.address) || !same(e.method, e.tokenContract, order.tokenContract))) {
      await alert(`⚠️ Чужой токен или адрес в платеже по заказу ${order.id}`);
      return "ignored";
    }
    if (!order && amount === "0") return "ignored";

    await tx.payment.upsert({
      where: { method_txHash: { method: e.method, txHash } },
      create: { method: e.method, txHash, orderId: order?.id, amount, confirmations: e.confirmations },
      update: { confirmations: e.confirmations },
    });

    if (!order) {
      await alert(`❓ Несопоставленный платёж на ${human} ${method.token}`);
      return "unmatched";
    }

    const other = await tx.payment.findFirst({ where: { orderId: order.id, NOT: { txHash } } });
    if (other) {
      if (!seen) await alert(`⚠️ Повторный платёж ${human} по заказу ${order.id}: возможен возврат`);
      return "ignored";
    }

    const late = e.blockTime * 1000 > order.expiresAt.getTime();
    if (late) {
      if (order.status === "pending") await transition(tx, order.id, ["pending"], "expired");
      if (!seen) await alert(`⏰ Поздний платёж ${human} по заказу ${order.id}: выдайте вручную или верните`);
      return "updated";
    }

    // expired тоже допускаем: платёж отправлен вовремя, а вебхук пришёл позже
    const open = ["pending", "expired", "detected"] as const;
    if (BigInt(amount) < BigInt(order.amount)) {
      if (e.confirmations < method.confirmations) return "updated";
      if (await transition(tx, order.id, [...open], "underpaid", { amountKey: null }))
        await alert(`🔻 Недоплата по заказу ${order.id}: пришло ${human}`);
      return "updated";
    }

    if (e.confirmations < method.confirmations) {
      await transition(tx, order.id, ["pending", "expired"], "detected");
      return "updated";
    }
    await transition(tx, order.id, ["pending", "expired"], "detected");
    if (await transition(tx, order.id, ["detected"], "confirmed", { amountKey: null }))
      await tx.fulfillment.createMany({ data: [{ orderId: order.id }], skipDuplicates: true });
    return "updated";
  });
}
