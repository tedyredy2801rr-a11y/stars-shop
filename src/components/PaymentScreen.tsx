"use client";
import QRCode from "qrcode";
import { useCallback, useEffect, useState } from "react";
import { STATUS_LABELS } from "@/lib/status";
import { api, haptic } from "@/lib/telegram";
import type { OrderDto } from "@/server/orders";

const FINAL = ["completed", "underpaid"];

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      haptic.ok();
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      haptic.error();
    }
  };
  return (
    <button onClick={copy} className="card w-full text-left">
      <div className="hint text-xs">{label} · {copied ? "скопировано ✓" : "нажмите, чтобы скопировать"}</div>
      <div className="mt-1 break-all font-mono text-base select-all">{value}</div>
    </button>
  );
}

export default function PaymentScreen({ initial }: { initial: OrderDto }) {
  const [order, setOrder] = useState(initial);
  const [qr, setQr] = useState("");
  const [left, setLeft] = useState(() => Date.parse(initial.expiresAt) - Date.parse(initial.serverNow));
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState("");

  const refresh = useCallback(async () => {
    try { setOrder(await api<OrderDto>(`/api/orders/${initial.id}`)); } catch { /* повторим на следующем тике */ }
  }, [initial.id]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (FINAL.includes(order.status)) return;
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [order.status, refresh]);

  // Таймер считается от времени сервера, а не от часов телефона
  useEffect(() => {
    const deadline = Date.now() + (Date.parse(order.expiresAt) - Date.parse(order.serverNow));
    const tick = () => setLeft(Math.max(0, deadline - Date.now()));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [order.expiresAt, order.serverNow]);

  useEffect(() => {
    QRCode.toDataURL(order.address, { width: 220, margin: 2 }).then(setQr).catch(() => setQr(""));
  }, [order.address]);

  const check = async () => {
    haptic.tap();
    setChecking(true);
    setMessage("");
    try {
      const next = await api<OrderDto>(`/api/orders/${order.id}/check`, undefined, true);
      setOrder(next);
      if (next.manual) { setMessage("Сообщили продавцу. Он проверит кошелёк и отправит заказ."); haptic.ok(); }
      else if (next.status === "pending") setMessage("Платёж пока не виден. Обычно это занимает несколько минут.");
      else haptic.ok();
    } catch (e) {
      haptic.error();
      setMessage((e as Error).message);
    } finally {
      setChecking(false);
    }
  };

  const payable = order.status === "pending" && left > 0;
  const mm = String(Math.floor(left / 60000)).padStart(2, "0");
  const ss = String(Math.floor(left / 1000) % 60).padStart(2, "0");

  return (
    <div className="space-y-3">
      <div className="card">
        <div className="text-lg font-bold">
          {order.kind === "STARS" ? `${order.quantity} Stars` : `Premium ${order.quantity} мес.`} → @{order.recipient}
        </div>
        <div className="mt-1">Статус: <b>{STATUS_LABELS[order.status]}</b></div>
        {payable && <div className="hint">Осталось на оплату: <b>{mm}:{ss}</b></div>}
      </div>

      {payable && (
        <>
          <div className="rounded-xl border p-3 text-sm" style={{ borderColor: "var(--danger)", color: "var(--danger)" }}>
            {order.warning}
          </div>
          {qr && <img src={qr} alt="QR-код адреса" className="mx-auto rounded-xl" width={220} height={220} />}
          <div className="hint text-center text-xs">QR содержит только адрес: сумму и комментарий введите вручную</div>
          <CopyRow label={`Сумма, ${order.token} (${order.methodLabel})`} value={order.amount} />
          <CopyRow label={`Адрес · ${order.network}`} value={order.address} />
          {order.memo && <CopyRow label="Комментарий (memo) — обязательно" value={order.memo} />}
          <div className="card text-sm">
            На адрес должна прийти <b>ровно эта сумма</b>. Комиссию сети и комиссию биржи за вывод оплачиваете вы сверх неё.
            {order.contract && <div className="hint mt-2 break-all text-xs">Контракт токена: {order.contract}</div>}
          </div>
        </>
      )}

      {order.status === "expired" && <div className="card">Не переводите деньги по этому заказу. Если уже отправили, напишите в поддержку.</div>}
      {order.status === "underpaid" && <div className="card">Пришло меньше нужного. Напишите в поддержку и укажите номер заказа.</div>}
      {order.status === "failed" && <div className="card">Выдача не удалась. Заказ в очереди на повтор или ручной возврат.</div>}

      {(order.manual ? ["pending", "expired"] : ["pending", "detected", "expired"]).includes(order.status) && (
        <button className="btn w-full" onClick={check} disabled={checking}>
          {checking ? "Отправляем…" : order.manual ? "Я оплатил" : "Проверить оплату"}
        </button>
      )}
      {message && <div className="hint text-center text-sm">{message}</div>}
      <div className="hint text-center text-xs">Заказ {order.id}</div>
    </div>
  );
}
