/** Подписывает тестовый initData вашим BOT_TOKEN, чтобы открыть приложение в обычном браузере. */
import { env } from "@/server/env";
import { signInitData } from "@/server/initData";

console.log(signInitData({
  auth_date: String(Math.floor(Date.now() / 1000)),
  user: JSON.stringify({ id: 1, first_name: "Dev", username: process.argv[2] ?? "devuser" }),
}, env("BOT_TOKEN")));
