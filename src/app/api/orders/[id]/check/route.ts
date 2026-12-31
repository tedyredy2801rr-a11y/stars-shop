import { db } from "@/server/db";
import { ApiError, authenticate, handle, rateLimit } from "@/server/http";
import { manualPayments } from "@/server/env";
import { claimPayment } from "@/server/manual";
import { expireDueOrders, serialize } from "@/server/orders";
import { applyPayment } from "@/server/payments/apply";
import { paymentProvider } from "@/server/payments/provider";

type Ctx = { params: Promise<{ id: string }> };

export const POST = handle(async (req, { params }: Ctx) => {
  const user = await authenticate(req);
  rateLimit(`check:${user.id}`, 6);
  const where = { id: (await params).id, userId: user.id };
  const order = await db.order.findFirst({ where });
  if (!order) throw new ApiError(404, "Заказ не найден");
  if (manualPayments()) {
    if (["pending", "expired"].includes(order.status)) await claimPayment(order);
  } else if (["pending", "detected", "expired"].includes(order.status))
    for (const event of await paymentProvider.checkOrder(order)) await applyPayment(event);
  await expireDueOrders();
  return serialize((await db.order.findFirst({ where }))!);
});
