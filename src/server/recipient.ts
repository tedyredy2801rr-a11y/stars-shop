import { env, mode } from "./env";

export interface Recipient { username: string; name: string; avatarUrl: string | null }

/**
 * Bot API не умеет искать пользователей по @username, поэтому в боевом режиме
 * нужен ваш сервис выдачи: GET {FULFILLMENT_URL}/recipient?username=&kind=
 */
export async function findRecipient(username: string, kind: "STARS" | "PREMIUM"): Promise<Recipient | null> {
  const kindOfLookup = mode("RECIPIENT_MODE");
  // Без сервиса проверки имя неизвестно: показываем только ник, админ проверит его при выдаче
  if (kindOfLookup === "manual") return { username, name: `@${username}`, avatarUrl: null };
  if (kindOfLookup === "mock") {
    if (username.startsWith("nouser")) return null;
    return { username, name: `Тестовый ${username}`, avatarUrl: null };
  }
  const res = await fetch(
    `${env("FULFILLMENT_URL")}/recipient?username=${encodeURIComponent(username)}&kind=${kind}`,
    { headers: { authorization: `Bearer ${env("FULFILLMENT_API_KEY")}` }, signal: AbortSignal.timeout(10_000) },
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`recipient lookup: ${res.status}`);
  const data = (await res.json()) as { name: string; avatarUrl?: string };
  return { username, name: data.name, avatarUrl: data.avatarUrl ?? null };
}
