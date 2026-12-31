import { z } from "zod";
import { normalizeUsername } from "@/lib/username";
import { db } from "@/server/db";
import { ApiError, authenticate, handle, rateLimit } from "@/server/http";
import { createOrder, expireDueOrders, serialize } from "@/server/orders";

const body = z.object({ sku: z.string(), username: z.string().max(64), method: z.string() });

export const GET = handle(async (req) => {
  const user = await authenticate(req);
  await expireDueOrders();
  const orders = await db.order.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 50 });
  return orders.map(serialize);
});

export const POST = handle(async (req) => {
  const user = await authenticate(req);
  rateLimit(`order:${user.id}`, 10);
  const parsed = body.safeParse(await req.json().catch(() => null));
  const username = parsed.success ? normalizeUsername(parsed.data.username) : null;
  if (!parsed.success || !username) throw new ApiError(400, "Некорректные данные заказа");
  return serialize(await createOrder(user.id, { ...parsed.data, username }));
});
