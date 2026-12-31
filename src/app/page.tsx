"use client";
import { useEffect, useState } from "react";
import Admin from "@/components/Admin";
import PaymentScreen from "@/components/PaymentScreen";
import Shop, { type Catalog } from "@/components/Shop";
import { STATUS_LABELS } from "@/lib/status";
import { api, haptic, useBackButton, useTelegramViewport } from "@/lib/telegram";
import type { OrderDto } from "@/server/orders";

const TABS = [["shop", "Магазин"], ["orders", "Мои заказы"], ["faq", "FAQ / Поддержка"]] as const;
const FAQ = [
  ["Нужен ли пароль или код входа?", "Нет. Только публичный @username. Никому не сообщайте пароль, код входа и облачный пароль."],
  ["Сколько времени на оплату?", "20 минут. После этого создайте новый заказ."],
  ["Почему сумма с «хвостом»?", "По ней мы узнаём ваш платёж. Переведите ровно указанную сумму."],
  ["Что если отправил меньше или не в той сети?", "Напишите в поддержку с номером заказа и хешем транзакции. Перевод в чужой сети может быть невозвратным."],
] as const;

export default function Page() {
  useTelegramViewport();
  const [tab, setTab] = useState<(typeof TABS)[number][0] | "admin">("shop");
  const [admin, setAdmin] = useState(false);
  useEffect(() => { api<{ admin: boolean }>("/api/me").then((me) => setAdmin(me.admin)).catch(() => {}); }, []);
  const tabs = admin ? [...TABS, ["admin", "Админ"] as const] : TABS;
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [order, setOrder] = useState<OrderDto | null>(null);
  const [orders, setOrders] = useState<OrderDto[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const load = () => api<Catalog>("/api/catalog").then(setCatalog).catch((e) => setError(e.message));
    void load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (tab !== "orders" || order) return;
    setError("");
    api<OrderDto[]>("/api/orders").then(setOrders).catch((e) => setError(e.message));
  }, [tab, order]);
  useBackButton(order ? () => { setOrder(null); setTab("orders"); } : null);

  return (
    <div className="flex flex-col" style={{ height: "var(--app-height, 100dvh)" }}>
      <main className="flex-1 overflow-y-auto p-4" style={{ paddingTop: "calc(var(--safe-top, 0px) + 16px)" }}>
        {error && <div role="alert" className="mb-3" style={{ color: "var(--danger)" }}>{error}</div>}
        {order && <PaymentScreen key={order.id} initial={order} />}
        {!order && tab === "shop" && catalog && <Shop catalog={catalog} onOrder={setOrder} />}
        {!order && tab === "orders" && (
          <div className="space-y-2">
            {orders?.length === 0 && <div className="hint text-center">Заказов пока нет</div>}
            {orders?.map((o) => (
              <button key={o.id} className="card w-full text-left" onClick={() => { haptic.tap(); setOrder(o); }}>
                <div className="flex justify-between">
                  <b>{o.kind === "STARS" ? `${o.quantity} Stars` : `Premium ${o.quantity} мес.`}</b>
                  <span>${o.priceUsd}</span>
                </div>
                <div className="hint text-sm">@{o.recipient} · {o.methodLabel} · {STATUS_LABELS[o.status]}</div>
              </button>
            ))}
          </div>
        )}
        {!order && tab === "admin" && admin && <Admin />}
        {!order && tab === "faq" && (
          <div className="space-y-2">
            {FAQ.map(([q, a]) => (
              <details key={q} className="card"><summary className="font-semibold">{q}</summary><p className="mt-2">{a}</p></details>
            ))}
            <div className="card">Поддержка: напишите администратору магазина и укажите номер заказа.</div>
          </div>
        )}
      </main>
      <nav className="grid auto-cols-fr grid-flow-col border-t border-black/10" style={{ paddingBottom: "var(--safe-bottom, 0px)", background: "var(--card)" }}>
        {tabs.map(([id, label]) => (
          <button key={id} className="py-3 text-sm font-medium" style={{ color: tab === id ? "var(--accent)" : "var(--hint)" }}
            onClick={() => { haptic.tap(); setOrder(null); setTab(id); }}>
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
