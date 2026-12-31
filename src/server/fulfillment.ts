import type { Order } from "@prisma/client";
import { db } from "./db";
import { env, mode } from "./env";
import { orderLine } from "./manual";
import { transition } from "./status";

export type DeliveryResult =
  | { state: "delivered"; externalId: string }
  | { state: "rejected"; error: string } // точно НЕ отправлено, можно повторять
  | { state: "unknown"; error: string } // мог быть отправлен
  | { state: "manual" }; // выдаёт человек

export interface Deliverer {
  /** ОБЯЗАН быть идемпотентным по order.id: повторный вызов не отправляет второй раз. */
  deliver(order: Order): Promise<DeliveryResult>;
}

class MockDeliverer implements Deliverer {
  async deliver(order: Order): Promise<DeliveryResult> {
    if (order.recipient.startsWith("failme")) return { state: "rejected", error: "mock failure" };
    return { state: "delivered", externalId: `mock-${order.id}` };
  }
}

class ManualDeliverer implements Deliverer {
  async deliver(): Promise<DeliveryResult> {
    return { state: "manual" };
  }
}

class HttpDeliverer implements Deliverer {
  async deliver(order: Order): Promise<DeliveryResult> {
    try {
      const res = await fetch(`${env("FULFILLMENT_URL")}/deliver`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${env("FULFILLMENT_API_KEY")}`,
          "idempotency-key": order.id,
        },
        body: JSON.stringify({ orderId: order.id, username: order.recipient, kind: order.kind, quantity: order.quantity }),
        signal: AbortSignal.timeout(60_000),
      });
      if (res.ok) return { state: "delivered", externalId: ((await res.json()) as { id: string }).id };
      // 4xx (кроме конфликтов и таймаута) — сервис гарантированно ничего не отправил
      if (res.status >= 400 && res.status < 500 && ![408, 409].includes(res.status))
        return { state: "rejected", error: `HTTP ${res.status}` };
      return { state: "unknown", error: `HTTP ${res.status}` };
    } catch (e) {
      return { state: "unknown", error: String(e) };
    }
  }
}

const MAX_ATTEMPTS = 5;
const STALE_MS = 3 * 60_000;
const backoff = (attempt: number) => new Date(Date.now() + 30_000 * 2 ** attempt);

export class FulfillmentService {
  constructor(private deliverer: Deliverer) {}

  async process(orderId: string): Promise<void> {
    // Атомарный захват: второй воркер или повторный вебхук сюда не пройдёт
    const claimed = await db.$transaction(async (tx) => {
      const { count } = await tx.fulfillment.updateMany({
        where: {
          orderId,
          OR: [
            { state: "queued", nextAttemptAt: { lte: new Date() } },
            { state: "sending", updatedAt: { lt: new Date(Date.now() - STALE_MS) } },
          ],
        },
        data: { state: "sending", attempts: { increment: 1 } },
      });
      if (!count) return false;
      await transition(tx, orderId, ["confirmed", "failed"], "delivering");
      return true;
    });
    if (!claimed) return;

    const order = await db.order.findUniqueOrThrow({ where: { id: orderId }, include: { fulfillment: true } });
    const attempts = order.fulfillment!.attempts;
    const result = await this.deliverer.deliver(order);

    await db.$transaction(async (tx) => {
      if (result.state === "delivered") {
        await tx.fulfillment.update({ where: { orderId }, data: { state: "done", externalId: result.externalId, lastError: null } });
        await transition(tx, orderId, ["delivering", "failed"], "completed");
        return;
      }
      if (result.state === "manual") {
        await tx.fulfillment.update({ where: { orderId }, data: { state: "manual", lastError: "ждёт ручной выдачи" } });
        await tx.adminAlert.createMany({
          data: [{ orderId, action: "delivery", text: `📦 Оплачено, выдайте на Fragment:\n${orderLine(order)}\nЗаказ: ${orderId}` }],
          skipDuplicates: true,
        });
        return;
      }
      const exhausted = attempts >= MAX_ATTEMPTS;
      // При unknown повтор идёт с тем же idempotency-key; статус остаётся delivering
      await tx.fulfillment.update({
        where: { orderId },
        data: { state: exhausted ? "manual" : "queued", lastError: result.error, nextAttemptAt: backoff(attempts) },
      });
      if (result.state === "rejected" || exhausted) await transition(tx, orderId, ["delivering"], "failed");
      if (exhausted)
        await tx.adminAlert.create({
          data: { text: `🛠 Заказ ${orderId}: выдача не удалась (${result.state}: ${result.error}). Проверьте, затем /retry ${orderId} или /refunded ${orderId}` },
        });
    });
  }

  async processDue() {
    const due = await db.fulfillment.findMany({
      where: {
        OR: [
          { state: "queued", nextAttemptAt: { lte: new Date() } },
          { state: "sending", updatedAt: { lt: new Date(Date.now() - STALE_MS) } },
        ],
      },
      take: 10, orderBy: { nextAttemptAt: "asc" },
    });
    for (const f of due) await this.process(f.orderId);
  }
}

export const createFulfillmentService = () => {
  const m = mode("FULFILLMENT_MODE");
  return new FulfillmentService(m === "mock" ? new MockDeliverer() : m === "http" ? new HttpDeliverer() : new ManualDeliverer());
};
