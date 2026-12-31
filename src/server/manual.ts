/** Ручной режим: покупатель сообщает об оплате, админ подтверждает кнопками. */
import type { Order } from "@prisma/client";
import { getMethod } from "@/config/payments";
import { formatUnits } from "@/lib/money";
import { db } from "./db";
import { transition } from "./status";

export const orderLine = (o: Order) =>
  `${o.kind === "STARS" ? `${o.quantity} Stars` : `Premium ${o.quantity} мес.`} → @${o.recipient}`;

export async function claimPayment(order: Order) {
  await db.$transaction(async (tx) => {
    // detected не истекает по таймеру, пока админ проверяет кошелёк
    await transition(tx, order.id, ["pending"], "detected");
    const amount = formatUnits(BigInt(order.amount), order.decimals);
    await tx.adminAlert.createMany({
      data: [{
        orderId: order.id, action: "payment",
        text: `💰 Покупатель нажал «Я оплатил»\n${orderLine(order)}\nЖдём: ${amount} (${getMethod(order.method)!.label})${order.memo ? `\nКомментарий: ${order.memo}` : ""}\nКошелёк: ${order.address}\nЗаказ: ${order.id}\n\nСначала проверьте кошелёк.`,
      }],
      skipDuplicates: true,
    });
  });
}

export async function confirmPayment(orderId: string): Promise<boolean> {
  return db.$transaction(async (tx) => {
    await transition(tx, orderId, ["pending", "expired"], "detected");
    if (!(await transition(tx, orderId, ["detected"], "confirmed", { amountKey: null }))) return false;
    await tx.fulfillment.createMany({ data: [{ orderId }], skipDuplicates: true });
    return true;
  });
}

export async function rejectPayment(orderId: string): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const done = await transition(tx, orderId, ["detected"], "expired");
    // Покупатель сможет нажать «Я оплатил» ещё раз
    if (done) await tx.adminAlert.deleteMany({ where: { orderId, action: "payment" } });
    return done;
  });
}

export async function confirmDelivery(orderId: string): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const { count } = await tx.fulfillment.updateMany({ where: { orderId, state: "manual" }, data: { state: "done" } });
    if (!count) return false;
    await transition(tx, orderId, ["delivering", "failed"], "completed");
    return true;
  });
}
