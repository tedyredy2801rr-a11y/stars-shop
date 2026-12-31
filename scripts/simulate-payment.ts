/** Только для локальной разработки: npm run simulate -- <orderId> [under] [url] */
import { getMethod } from "@/config/payments";
import { db } from "@/server/db";
import { env, mockPayments } from "@/server/env";
import { sign } from "@/server/payments/provider";

if (!mockPayments()) throw new Error("Нужен MOCK_PAYMENTS=true вне production");
const [orderId, variant, url = "http://localhost:3000"] = process.argv.slice(2);
const order = await db.order.findUniqueOrThrow({ where: { id: orderId } });
const body = JSON.stringify({
  orderId, method: order.method, txHash: `mocktx-${order.id}`, to: order.address,
  tokenContract: order.tokenContract,
  amount: (variant === "under" ? BigInt(order.amount) / 2n : BigInt(order.amount)).toString(),
  confirmations: getMethod(order.method)!.confirmations,
  blockTime: Math.floor(Date.now() / 1000),
});
const ts = String(Math.floor(Date.now() / 1000));
const res = await fetch(`${url}/api/webhooks/payment`, {
  method: "POST",
  headers: { "content-type": "application/json", "x-timestamp": ts, "x-signature": sign(body, ts, env("PAYMENT_WEBHOOK_SECRET")) },
  body,
});
console.log(res.status, await res.text());
await db.$disconnect();
