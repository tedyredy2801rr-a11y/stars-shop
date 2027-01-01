// Переменные на сервере часто копируют из .env.example целиком. Чистим то, что там ломает или опасно.
export function cleanServerEnv(env) {
  for (const [k, v] of Object.entries(env)) {
    if (/^(BOT_TOKEN|DATABASE_URL|ADMIN_|WALLET_|WEBAPP_URL)/.test(k) && v)
      env[k] = v.trim().replace(/^["']+|["']+$/g, "").trim();
  }
  env.APP_ENV = "production"; // тестовые режимы на сервере запрещены
  delete env.MOCK_PAYMENTS;
  delete env.NEXT_PUBLIC_DEV_INIT_DATA;
  for (const k of ["RECIPIENT_MODE", "FULFILLMENT_MODE", "PAYMENT_MODE"]) if (env[k] === "mock") delete env[k];
  if (env.WEBAPP_URL?.includes("example.com")) delete env.WEBAPP_URL;
  if (env.WEBAPP_URL && !env.WEBAPP_URL.startsWith("https://")) delete env.WEBAPP_URL;

  // временный адрес от запуска на ПК больше не работает
  if (env.WEBAPP_URL?.includes("trycloudflare.com")) delete env.WEBAPP_URL;

  const problems = [];
  if (!/^\d+:[A-Za-z0-9_-]{30,}$/.test(env.BOT_TOKEN ?? ""))
    problems.push("BOT_TOKEN неверный. Нужна только строка от @BotFather вида 123456789:AAH... без слов, пробелов и кавычек.");
  if (!env.WEBAPP_URL && !env.RAILWAY_PUBLIC_DOMAIN)
    problems.push("Нет адреса сайта: в Railway откройте Settings → Networking → Generate Domain.");
  return problems;
}
