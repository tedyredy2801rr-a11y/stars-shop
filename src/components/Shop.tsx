"use client";
import { useState } from "react";
import { Gem } from "@/components/ui";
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

  const items = catalog.products.filter((p) => p.kind === kind);
  const tone = kind === "STARS" ? "var(--gold)" : "var(--violet)";
  const steps = ["product", "recipient", "method"] as const;
  // Берётся из свежего каталога (обновляется каждые 30 с), поэтому следует за курсом
  const stars = catalog.products.filter((p) => p.kind === "STARS");
  const priced = product?.kind === "STARS" ? [product] : stars;
  const inRub = priced.every((p) => p.rub !== null);
  const unit = Math.min(...priced.map((p) => (inRub ? p.rub! : Number(p.usd)) / p.quantity));
  const digits = inRub ? 2 : 4;
  const perStar = `${product ? "" : "от "}${unit.toLocaleString("ru-RU", { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${inRub ? "₽" : "$"}`;
  const coin = (label: string) => (label.toUpperCase().startsWith("USDC") ? "#2775ca" : "#26a17b");

  return (
    <div className="space-y-4" style={{ "--tone": tone } as React.CSSProperties}>
      <div className="flex gap-1.5" role="progressbar" aria-label="Шаг покупки" aria-valuemin={1} aria-valuemax={3} aria-valuenow={steps.indexOf(step) + 1}>
        {steps.map((s, i) => (
          <i key={s} className="h-1 flex-1 rounded-full" style={{ background: i <= steps.indexOf(step) ? tone : "var(--line)" }} />
        ))}
      </div>

      {step === "product" && (
        <>
          <div className="relative grid grid-cols-2 rounded-2xl p-1" style={{ background: "var(--card)", border: "1px solid var(--line)" }}>
            <i className="absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-xl transition-transform duration-300"
              style={{ background: tone, transform: kind === "STARS" ? "none" : "translateX(100%)" }} />
            {(["STARS", "PREMIUM"] as const).map((k) => (
              <button key={k} aria-pressed={kind === k} className="relative py-2.5 font-extrabold"
                style={{ color: kind !== k ? "var(--hint)" : k === "STARS" ? "#231a00" : "#fff" }}
                onClick={() => { haptic.tap(); setKind(k); setProduct(null); setRecipient(null); }}>
                {k === "STARS" ? "Stars" : "Premium"}
              </button>
            ))}
          </div>

          <div className="hero">
            <Gem key={product?.sku ?? kind} kind={kind} size={92} className={`pop mx-auto ${kind === "STARS" ? "drop-shadow-[0_8px_24px_rgba(255,197,61,.35)]" : "drop-shadow-[0_8px_24px_rgba(123,92,255,.5)]"}`} />
            <div className="display mt-2 text-3xl">
              {product ? product.title : kind === "STARS" ? "Telegram Stars" : "Telegram Premium"}
            </div>
            <div className="mt-1 text-sm text-white/70">
              {product ? `${price(product)}, это $${product.usd} в крипте` : "Отправим по @username, пароль не нужен"}
            </div>
          </div>

          {kind === "STARS" && (
            <div className="card flex items-center justify-between gap-3">
              <span className="flex items-center gap-2">
                <Gem kind="STARS" size={22} />
                <span>
                  <b className="block">1 звезда у нас</b>
                  <span className="hint block text-xs">{product ? `в пакете ${product.title}` : "цена по текущему курсу"}</span>
                </span>
              </span>
              <span className="display text-lg" style={{ color: "var(--text)" }}>{perStar}</span>
            </div>
          )}

          <div className={kind === "STARS" ? "grid grid-cols-2 gap-2.5" : "space-y-2.5"}>
            {items.map((p) => (
              <button key={p.sku} aria-pressed={product?.sku === p.sku}
                className={`pick w-full p-3.5 text-left ${kind === "PREMIUM" ? "flex items-center justify-between" : ""}`}
                onClick={() => { haptic.tap(); setProduct(p); setRecipient(null); }}>
                <span className="flex items-center gap-2">
                  <Gem kind={p.kind} size={20} />
                  <span className="display text-lg">{p.kind === "STARS" ? p.quantity.toLocaleString("ru-RU") : `${p.quantity} мес.`}</span>
                </span>
                <span className={`block ${kind === "PREMIUM" ? "text-right" : "mt-1.5"}`}>
                  <b>{price(p)}</b>
                  {p.kind === "PREMIUM" && p.rub !== null
                    ? <span className="hint block text-xs">{Math.round(p.rub / p.quantity)} ₽ в месяц</span>
                    : p.rub !== null && <span className="hint ml-2 text-xs">${p.usd}</span>}
                </span>
              </button>
            ))}
          </div>
        </>
      )}

      {step === "recipient" && (
        <>
          <h2 className="title">Кому отправить {product!.title}?</h2>
          <input value={input} placeholder="@username" autoCapitalize="none" autoCorrect="off" maxLength={64} aria-label="Username получателя"
            onChange={(e) => { setInput(e.target.value); setRecipient(null); setError(""); }} />
          <button className="ghost w-full" onClick={buySelf} disabled={busy}>Купить себе</button>
          {recipient && (
            <div className="card pop flex items-center gap-3">
              {recipient.avatarUrl
                ? <img src={recipient.avatarUrl} alt="" className="h-12 w-12 rounded-full" />
                : <div className="btn flex h-12 w-12 items-center justify-center !rounded-full !p-0">{recipient.name[0]}</div>}
              <div className="min-w-0"><b className="break-all">{recipient.name}</b><div className="hint break-all">@{recipient.username}</div></div>
            </div>
          )}
          <p className="hint text-sm">Нужен только публичный @username. Пароли и коды входа мы не спрашиваем.</p>
        </>
      )}

      {step === "method" && (
        <>
          <h2 className="title">Чем платить?</h2>
          <div className="space-y-2">
            {catalog.methods.map((m) => (
              <button key={m.id} aria-pressed={method === m.id} className="pick flex w-full items-center gap-3 p-3 text-left"
                onClick={() => { haptic.tap(); setMethod(m.id); }}>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg font-extrabold text-white" style={{ background: coin(m.label) }}>
                  {m.label.toUpperCase().startsWith("USDC") ? "$" : "₮"}
                </span>
                <span className="min-w-0 flex-1"><b className="block">{m.label}</b><span className="hint text-xs">{m.network}</span></span>
                <span className="h-5 w-5 rounded-full" style={{ border: method === m.id ? "6px solid var(--violet)" : "2px solid var(--line)" }} />
              </button>
            ))}
          </div>
          {method && <div className="card text-sm" style={{ borderColor: "var(--danger)", color: "var(--danger)" }}>{catalog.methods.find((m) => m.id === method)!.warning}</div>}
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
