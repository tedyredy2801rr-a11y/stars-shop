import { NextResponse } from "next/server";
import { applyPayment } from "@/server/payments/apply";
import { paymentProvider, type PaymentEvent } from "@/server/payments/provider";

export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 10_000) return NextResponse.json({ error: "too large" }, { status: 413 });
  let event: PaymentEvent | null;
  try {
    event = paymentProvider.parseWebhook(raw, req.headers);
  } catch (e) {
    console.error(e);
    // 400 для мусора в теле, 500 для ошибки настройки
    const bad = e instanceof SyntaxError || (e as Error).name === "ZodError";
    return NextResponse.json({ error: "invalid" }, { status: bad ? 400 : 500 });
  }
  if (!event) return NextResponse.json({ error: "bad signature" }, { status: 401 });
  try {
    return NextResponse.json({ result: await applyPayment(event) });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "retry later" }, { status: 500 });
  }
}
