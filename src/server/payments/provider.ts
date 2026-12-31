import { createHmac, timingSafeEqual } from "node:crypto";
import type { Order } from "@prisma/client";
import { z } from "zod";
import { PAYMENT_METHODS, type PaymentMethodId } from "@/config/payments";
import { env } from "../env";

export const paymentEventSchema = z.object({
  method: z.enum(PAYMENT_METHODS.map((m) => m.id) as [PaymentMethodId, ...PaymentMethodId[]]),
  txHash: z.string().min(8).max(128),
  to: z.string().min(1),
  tokenContract: z.string().min(1),
  amount: z.string().regex(/^\d{1,40}$/), // минимальные единицы токена
  confirmations: z.number().int().min(0),
  /** Время блока (unix, сек). Нужно, чтобы отличить поздний платёж от поздней доставки вебхука. */
  blockTime: z.number().int().positive(),
  memo: z.string().max(128).optional(),
  /** Если шлюз сам выставляет счёт и знает наш заказ */
  orderId: z.string().optional(),
});
export type PaymentEvent = z.infer<typeof paymentEventSchema>;

export interface PaymentProvider {
  /** Проверяет подпись и разбирает вебхук. null = подпись неверна. */
  parseWebhook(rawBody: string, headers: Headers): PaymentEvent | null;
  /** Ручная проверка по кнопке: что индексатор уже видит по заказу. */
  checkOrder(order: Order): Promise<PaymentEvent[]>;
}

/** Подпись: x-signature = hex(HMAC_SHA256(secret, `${x-timestamp}.${rawBody}`)) */
export const sign = (body: string, ts: string, secret: string) =>
  createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex");

export class HmacWebhookProvider implements PaymentProvider {
  parseWebhook(rawBody: string, headers: Headers): PaymentEvent | null {
    const ts = headers.get("x-timestamp") ?? "";
    const given = headers.get("x-signature") ?? "";
    if (!/^\d+$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return null;
    if (!/^[0-9a-f]{64}$/.test(given)) return null;
    const secret = env("PAYMENT_WEBHOOK_SECRET");
    if (secret.length < 32) throw new Error("PAYMENT_WEBHOOK_SECRET короче 32 символов");
    if (!timingSafeEqual(Buffer.from(given, "hex"), Buffer.from(sign(rawBody, ts, secret), "hex"))) return null;
    return paymentEventSchema.parse(JSON.parse(rawBody));
  }

  async checkOrder(order: Order): Promise<PaymentEvent[]> {
    const base = process.env.PAYMENT_PROVIDER_URL;
    if (!base) return [];
    const query = new URLSearchParams({
      orderId: order.id, method: order.method, address: order.address,
      amount: order.amount, memo: order.memo ?? "",
    });
    const res = await fetch(`${base}/payments?${query}`, {
      headers: { authorization: `Bearer ${env("PAYMENT_PROVIDER_API_KEY")}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`payment provider: ${res.status}`);
    return z.array(paymentEventSchema).parse(await res.json());
  }
}

export const paymentProvider: PaymentProvider = new HmacWebhookProvider();
