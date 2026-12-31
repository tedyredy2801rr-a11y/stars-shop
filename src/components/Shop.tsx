"use client";
import { useState } from "react";
import { normalizeUsername } from "@/lib/username";
import { api, haptic, tg, useBackButton, useMainButton } from "@/lib/telegram";
import type { Product } from "@/lib/catalog";
import type { OrderDto } from "@/server/orders";
import type { Recipient } from "@/server/recipient";

export interface Catalog {
  products: Product[];
  methods: { id: string; label: string; network: string; warning: string }[];
}
type Step = "product" | "recipient" | "method";

const price = (p: Product) => (p.rub === null ? `$${p.usd}` : `${p.rub} ₽`);

export default function Shop({ catalog, onOrder }: { catalog: Catalog; onOrder: (o: OrderDto) => void }) {
  const [step, setStep] = useState<Step>("product");
  const [kind, setKind] = useState<Product["kind"]>("STARS");
  const [picked, setProduct] = useState<Product | null>(null);
  // Цена берётся из свежего каталога: курс мог измениться после выбора
  const product = catalog.products.find((p) => p.sku === picked?.sku) ?? null;
  const [input, setInput] = useState("");
  const [recipient, setRecipient] = useState<Recipient | null>(null);
  const [method, setMethod] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try { await fn(); } catch (e) { haptic.error(); setError((e as Error).message); } finally { setBusy(false); }
  };

  const check = (value: string) => run(async () => {
    const username = normalizeUsername(value);
    if (!username) throw new Error("Введите @username: латиница, цифры, _");
    setRecipient(await api<Recipient>("/api/recipient", { username, kind: product!.kind }));
    haptic.ok();
  });

  const buySelf = async () => {
    haptic.tap();
    let username = tg()?.initDataUnsafe.user?.username;
    if (!username) username = (await api<{ username: string | null }>("/api/me").catch(() => null))?.username ?? undefined;
    if (!username) return setError("У вас не задан @username. Добавьте его в настройках Telegram.");
    setInput(`@${username}`);
    await check(username);
  };

  const main = () => {
    if (busy) return;
    if (step === "product" && product) setStep("recipient");
    else if (step === "recipient") {
      if (recipient) setStep("method");
      else void check(input);
    } else if (step === "method" && method)
      void run(async () => {
        const app = tg();
        // Без разрешения бот не сможет присылать уведомления
        if (app?.isVersionAtLeast("6.9") && !app.initDataUnsafe.user?.allows_write_to_pm) app.requestWriteAccess?.();
        onOrder(await api<OrderDto>("/api/orders", { sku: product!.sku, username: recipient!.username, method }));
        haptic.ok();
      });
  };

  const mainText =
    step === "product" ? (product ? `Далее · ${price(product)}` : null)
    : step === "recipient" ? (recipient ? "К выбору оплаты" : input.trim() ? "Проверить получателя" : null)
    : method ? `Оплатить ${price(product!)} · $${product!.usd}` : null;

  useMainButton(mainText, main, busy);
  useBackButton(step === "product" ? null : () => { setError(""); setStep(step === "method" ? "recipient" : "product"); });

  const selected = (on: boolean) => ({ outline: on ? "2px solid var(--accent)" : "none" });

  return (
    <div className="space-y-3">
      {step === "product" && (
        <>
          <div className="grid grid-cols-2 gap-2">
            {(["STARS", "PREMIUM"] as const).map((k) => (
              <button key={k} className={kind === k ? "btn" : "card"}
                onClick={() => { haptic.tap(); setKind(k); setProduct(null); setRecipient(null); }}>
                {k === "STARS" ? "⭐ Stars" : "💎 Premium"}
              </button>
            ))}
          </div>
          {catalog.products.filter((p) => p.kind === kind).map((p) => (
            <button key={p.sku} style={selected(product?.sku === p.sku)}
              className="card flex w-full justify-between"
              onClick={() => { haptic.tap(); setProduct(p); setRecipient(null); }}>
              <span>{p.title}</span>
              <span><b>{price(p)}</b>{p.rub !== null && <span className="hint ml-2 text-sm">${p.usd}</span>}</span>
            </button>
          ))}
        </>
      )}

      {step === "recipient" && (
        <>
          <h2 className="text-lg font-bold">Кому: {product!.title}</h2>
          <input value={input} placeholder="@username" autoCapitalize="none" autoCorrect="off" maxLength={64}
            onChange={(e) => { setInput(e.target.value); setRecipient(null); setError(""); }} />
          <button className="card w-full" onClick={buySelf} disabled={busy}>Купить себе</button>
          <div className="hint text-xs">Нужен только публичный @username. Пароли и коды входа мы не спрашиваем.</div>
          {recipient && (
            <div className="card flex items-center gap-3">
              {recipient.avatarUrl
                ? <img src={recipient.avatarUrl} alt="" className="h-12 w-12 rounded-full" />
                : <div className="btn flex h-12 w-12 items-center justify-center !rounded-full !p-0">{recipient.name[0]}</div>}
              <div><b>{recipient.name}</b><div className="hint">@{recipient.username}</div></div>
            </div>
          )}
        </>
      )}

      {step === "method" && (
        <>
          <h2 className="text-lg font-bold">Способ оплаты</h2>
          {catalog.methods.map((m) => (
            <button key={m.id} style={selected(method === m.id)} className="card flex w-full justify-between"
              onClick={() => { haptic.tap(); setMethod(m.id); }}>
              <b>{m.label}</b><span className="hint text-sm">{m.network}</span>
            </button>
          ))}
          {method && <div className="text-sm" style={{ color: "var(--danger)" }}>{catalog.methods.find((m) => m.id === method)!.warning}</div>}
        </>
      )}

      {error && <div role="alert" style={{ color: "var(--danger)" }}>{error}</div>}
      {/* Запасная кнопка для запуска вне Telegram */}
      {mainText && typeof window !== "undefined" && !tg()?.initData && (
        <button className="btn w-full" onClick={main} disabled={busy}>{mainText}</button>
      )}
    </div>
  );
}
