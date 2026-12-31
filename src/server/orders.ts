import { randomBytes, randomInt } from "node:crypto";
import { Prisma, type Order } from "@prisma/client";
import { getMethod, type PaymentMethod } from "@/config/payments";
import { formatUnits, parseUnits } from "@/lib/money";
import { db } from "./db";
import { manualPayments, mockPayments } from "./env";
import { ApiError } from "./http";
import { findRecipient } from "./recipient";
import { currentCatalog } from "./settings";
import { transition } from "./status";

export const PAYMENT_WINDOW_MS = 20 * 60_000;
/** Сколько сумма остаётся занятой после истечения, чтобы поздний платёж не ушёл чужому заказу. */
const AMOUNT_HOLD_MS = 24 * 60 * 60_000;
const MAX_OPEN_ORDERS = 3;

export function walletFor(method: PaymentMethod): { address: string; contract: string } {
  const address = process.env[method.walletEnv];
  const placeholder = method.contract.startsWith("REPLACE_");
  if (mockPayments()) return { address: address || `MOCK_${method.id}_ADDRESS`, contract: method.contract };
  // При ручном подтверждении контракт ни с чем не сверяется, достаточно кошелька
  if (!address || (placeholder && !manualPayments())) throw new ApiError(503, "Этот способ оплаты пока не настроен");
  return { address, contract: method.contract };
}

/** Хвост 0.0001–0.0199: меньше 2 центов, виден в любом кошельке. */
export const uniqueAmount = (usd: string, decimals: number) =>
  parseUnits(usd, decimals) + BigInt(randomInt(1, 200)) * 10n ** BigInt(decimals - 4);

export async function createOrder(userId: string, input: { sku: string; username: string; method: string }) {
  const product = (await currentCatalog()).products.find((p) => p.sku === input.sku);
  if (!product) throw new ApiError(400, "Тариф недоступен");
  const method = getMethod(input.method);
  if (!method) throw new ApiError(400, "Неизвестный способ оплаты");
  const { address, contract } = walletFor(method);
  if (!(await findRecipient(input.username, product.kind))) throw new ApiError(404, "Получатель не найден");

  await expireDueOrders();
  const open = await db.order.count({ where: { userId, status: { in: ["pending", "detected"] } } });
  if (open >= MAX_OPEN_ORDERS)
    throw new ApiError(429, "Уже есть 3 неоплаченных заказа. Оплатите один или дождитесь истечения.");

  for (let attempt = 0; attempt < 25; attempt++) {
    const amount = uniqueAmount(product.usd, method.decimals).toString();
    try {
      return await db.order.create({
        data: {
          userId, kind: product.kind, quantity: product.quantity, recipient: input.username,
          priceUsd: product.usd, method: method.id, address, tokenContract: contract,
          decimals: method.decimals, amount, amountKey: `${method.id}:${amount}`,
          memo: method.supportsMemo ? `S${randomBytes(5).toString("hex").toUpperCase()}` : null,
          expiresAt: new Date(Date.now() + PAYMENT_WINDOW_MS),
        },
      });
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
    }
  }
  throw new ApiError(503, "Не удалось подобрать сумму, попробуйте позже");
}

export async function expireDueOrders() {
  const due = await db.order.findMany({
    where: { status: "pending", expiresAt: { lt: new Date() } }, select: { id: true }, take: 100,
  });
  for (const { id } of due) await db.$transaction((tx) => transition(tx, id, ["pending"], "expired"));
  await db.order.updateMany({
    where: { status: "expired", amountKey: { not: null }, expiresAt: { lt: new Date(Date.now() - AMOUNT_HOLD_MS) } },
    data: { amountKey: null },
  });
}

export function serialize(o: Order) {
  const method = getMethod(o.method)!;
  return {
    id: o.id, kind: o.kind, quantity: o.quantity, recipient: o.recipient, priceUsd: o.priceUsd,
    status: o.status, method: o.method, methodLabel: method.label, network: method.network,
    token: method.token, warning: method.warning, contract: o.tokenContract.startsWith("REPLACE_") ? null : o.tokenContract, address: o.address,
    amount: formatUnits(BigInt(o.amount), o.decimals), memo: o.memo,
    expiresAt: o.expiresAt.toISOString(), createdAt: o.createdAt.toISOString(),
    serverNow: new Date().toISOString(), manual: manualPayments(),
  };
}
export type OrderDto = ReturnType<typeof serialize>;
