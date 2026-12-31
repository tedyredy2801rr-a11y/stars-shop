export function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Переменная окружения ${name} не задана`);
  return v;
}

/** Fail-safe: всё, что явно не объявлено разработкой, считается боевым режимом. */
export const isProd = () => process.env.APP_ENV !== "development";

/**
 * manual: всё подтверждает админ кнопками в Telegram (по умолчанию на сервере).
 * http: ваш сервис выдачи. mock: только при APP_ENV=development.
 */
export function mode(name: "RECIPIENT_MODE" | "FULFILLMENT_MODE" | "PAYMENT_MODE"): "mock" | "http" | "manual" {
  const v = process.env[name] || (isProd() ? "manual" : "mock");
  if (v !== "mock" && v !== "http" && v !== "manual") throw new Error(`Неизвестное значение ${name}=${v}`);
  if (v === "mock" && isProd()) throw new Error(`${name}=mock разрешён только при APP_ENV=development`);
  return v;
}

export const mockPayments = () => !isProd() && process.env.MOCK_PAYMENTS === "true";
export const manualPayments = () => mode("PAYMENT_MODE") === "manual";

export const adminUsernames = () =>
  (process.env.ADMIN_USERNAMES || "Kcas700").split(",").map((s) => s.trim().replace(/^@/, "").toLowerCase()).filter(Boolean);

export const adminIds = () =>
  (process.env.ADMIN_IDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
