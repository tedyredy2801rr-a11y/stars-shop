"use client";
import { useCallback, useEffect, useState } from "react";
import { api, haptic } from "@/lib/telegram";
import type { AdminOverview } from "@/app/api/admin/route";

function Field({ label, value, placeholder, onSave }: { label: string; value: string; placeholder?: string; onSave: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <div>
      <div className="hint mb-1 text-xs">{label}</div>
      <div className="flex gap-2">
        <input inputMode="decimal" value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value.replace(",", "."))} />
        <button className="btn" onClick={() => onSave(text.trim())}>OK</button>
      </div>
    </div>
  );
}

export default function Admin() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => api<AdminOverview>("/api/admin").then(setData).catch((e) => setError(e.message)), []);
  useEffect(() => {
    void load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [load]);

  const act = async (body: object) => {
    haptic.tap();
    setError("");
    try { setData(await api<AdminOverview>("/api/admin", body)); haptic.ok(); }
    catch (e) { haptic.error(); setError((e as Error).message); }
  };

  if (!data) return <div className="hint">{error || "Загрузка…"}</div>;
  const s = data.stats;
  return (
    <div className="space-y-3">
      {error && <div role="alert" style={{ color: "var(--danger)" }}>{error}</div>}
      <div className="card">
        <div>Пользователей: <b>{s.users}</b> · заказов: <b>{s.total}</b></div>
        <div>Выполнено: <b>{s.completed}</b> на <b>${s.revenueUsd}</b></div>
        <div>Курс: <b>{data.rate ?? "недоступен"} ₽</b> ({data.manual ? "ваш" : "ЦБ"})</div>
      </div>
      <div className="card space-y-2">
        <Field label="Свой курс ₽ за $ (пусто = авто по ЦБ)" value={data.manual ? String(data.rate) : ""}
          onSave={(v) => act({ type: "rate", value: v ? Number(v) : null })} />
        <Field label="Наценка на все цены, %" value={String(data.markup)} onSave={(v) => act({ type: "markup", value: Number(v) })} />
      </div>
      <details className="card">
        <summary className="font-semibold">Цены продажи, $</summary>
        <div className="mt-2 space-y-2">
          {data.products.map((p) => (
            <Field key={p.sku} label={`${p.title}: сейчас $${p.usd}${p.rub ? ` = ${p.rub} ₽` : ""} · закупка $${p.cost}`}
              value={p.base ?? ""} placeholder="из конфига" onSave={(v) => act({ type: "price", sku: p.sku, value: v || null })} />
          ))}
        </div>
      </details>
      <div className="card space-y-2">
        <b>Ручная обработка ({data.queue.length})</b>
        {data.queue.map((q) => (
          <div key={q.id}>
            <div className="break-all text-sm">@{q.recipient} · {q.id}<div className="hint">{q.error}</div></div>
            <div className="mt-1 flex gap-2">
              <button className="btn" onClick={() => act({ type: "retry", orderId: q.id })}>Повторить</button>
              <button className="btn" onClick={() => confirm("Деньги уже возвращены?") && act({ type: "refunded", orderId: q.id })}>Возвращено</button>
            </div>
          </div>
        ))}
      </div>
      <details className="card">
        <summary className="font-semibold">Последние заказы</summary>
        {data.recent.map((o) => <div key={o.id} className="mt-1 break-all text-sm">@{o.recipient} · ${o.priceUsd} · {o.status} · {o.id.slice(-6)}</div>)}
      </details>
      {data.unmatched.length > 0 && (
        <div className="card">
          <b>Несопоставленные платежи</b>
          {data.unmatched.map((p) => <div key={p.method + p.txHash} className="mt-1 break-all text-sm">{p.method} · {p.txHash}</div>)}
        </div>
      )}
    </div>
  );
}
