import type { OrderStatus, Prisma } from "@prisma/client";

/** Единственный способ менять статус: атомарно + запись уведомления в outbox. */
export async function transition(
  tx: Prisma.TransactionClient, orderId: string, from: OrderStatus[], to: OrderStatus,
  extra: Prisma.OrderUpdateManyMutationInput = {},
): Promise<boolean> {
  const { count } = await tx.order.updateMany({
    where: { id: orderId, status: { in: from } },
    data: { ...extra, status: to },
  });
  if (!count) return false;
  await tx.notification.createMany({ data: [{ orderId, status: to }], skipDuplicates: true });
  return true;
}
