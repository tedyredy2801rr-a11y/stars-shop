import { db } from "@/server/db";
import { ApiError, authenticate, handle } from "@/server/http";
import { expireDueOrders, serialize } from "@/server/orders";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (req, { params }: Ctx) => {
  const user = await authenticate(req);
  await expireDueOrders();
  const order = await db.order.findFirst({ where: { id: (await params).id, userId: user.id } });
  if (!order) throw new ApiError(404, "Заказ не найден");
  return serialize(order);
});
