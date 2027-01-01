"use client";
import { useEffect, useState } from "react";
import Admin from "@/components/Admin";
import PaymentScreen from "@/components/PaymentScreen";
import Shop, { type Catalog } from "@/components/Shop";
import { Gem, Icon } from "@/components/ui";
import { STATUS_LABELS } from "@/lib/status";
import { api, haptic, useBackButton, useTelegramViewport } from "@/lib/telegram";
import type { OrderDto } from "@/server/orders";

const TABS = [["shop", "Магазин"], ["orders", "Мои заказы"], ["faq", "Помощь"]] as const;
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
      <main className="flex-1 overflow-y-auto px-4 pb-6" style={{ paddingTop: "calc(var(--safe-top, 0px) + 16px)" }}>
        <div className="mx-auto max-w-md">
        <header className="mb-3 flex items-center gap-2">
          <Gem kind="STARS" size={26} /><span className="display text-base">Starsbuy</span>
        </header>
        {error && <div role="alert" className="mb-3" style={{ color: "var(--danger)" }}>{error}</div>}
        {order && <PaymentScreen key={order.id} initial={order} />}
        {!order && tab === "shop" && catalog && <Shop catalog={catalog} onOrder={setOrder} />}
        {!order && tab === "shop" && !catalog && !error && (
          <div className="space-y-3" aria-label="Загрузка">
            <div className="skeleton h-48" />
            <div className="grid grid-cols-2 gap-2.5">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-20" />)}</div>
          </div>
        )}
        {!order && tab === "orders" && (
          <div className="space-y-2.5">
            <h1 className="title">Мои заказы</h1>
            {orders === null && !error && <div className="skeleton h-20" />}
            {orders?.length === 0 && (
              <div className="card text-center">
                <p className="hint mb-3">Заказов пока нет</p>
                <button className="btn" onClick={() => setTab("shop")}>Выбрать товар</button>
              </div>
            )}
            {orders?.map((o) => (
              <button key={o.id} className="card flex w-full items-center gap-3 text-left" onClick={() => { haptic.tap(); setOrder(o); }}>
                <Gem kind={o.kind === "STARS" ? "STARS" : "PREMIUM"} size={34} className="shrink-0" />
                <span className="min-w-0 flex-1">
                  <b className="block">{o.kind === "STARS" ? `${o.quantity} Stars` : `Premium ${o.quantity} мес.`}</b>
                  <span className="hint block break-all text-xs">@{o.recipient}, {o.methodLabel}</span>
                  <span className="block text-xs font-bold" style={{ color: o.status === "completed" ? "var(--ok)" : ["failed", "underpaid"].includes(o.status) ? "var(--danger)" : o.status === "expired" ? "var(--hint)" : "var(--violet)" }}>
                    {STATUS_LABELS[o.status]}
                  </span>
                </span>
                <span className="display text-sm">${o.priceUsd}</span>
              </button>
            ))}
          </div>
        )}
        {!order && tab === "admin" && admin && <Admin />}
        {!order && tab === "faq" && (
          <div className="space-y-2.5">
            <h1 className="title">Помощь</h1>
            {FAQ.map(([q, a]) => (
              <details key={q} className="card"><summary className="font-bold">{q}</summary><p className="hint mt-2">{a}</p></details>
            ))}
            <div className="card">Поддержка: напишите администратору магазина и укажите номер заказа.</div>
          </div>
        )}
        </div>
      </main>
      <nav className="px-3 pt-1" style={{ paddingBottom: "calc(var(--safe-bottom, 0px) + 10px)" }}>
        <div className="mx-auto grid max-w-md auto-cols-fr grid-flow-col rounded-3xl p-1.5" style={{ background: "var(--card)", border: "1px solid var(--line)" }}>
          {tabs.map(([id, label]) => (
            <button key={id} aria-current={tab === id ? "page" : undefined} className="flex flex-col items-center gap-0.5 rounded-2xl py-1.5 text-xs font-bold"
              style={tab === id ? { color: "var(--text)", background: "color-mix(in srgb, var(--violet) 18%, transparent)" } : { color: "var(--hint)" }}
              onClick={() => { haptic.tap(); setOrder(null); setTab(id); }}>
              <Icon name={id} />{label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
