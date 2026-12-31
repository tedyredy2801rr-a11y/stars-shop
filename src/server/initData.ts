import { createHmac, timingSafeEqual } from "node:crypto";

export interface TgUser {
  id: number;
  username?: string;
  first_name?: string;
  language_code?: string;
  allows_write_to_pm?: boolean;
}

export class AuthError extends Error {}

/** https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app */
export function validateInitData(
  initData: string, botToken: string, maxAgeSec = 86_400, now = Date.now(),
): { user: TgUser; startParam?: string } {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) throw new AuthError("no hash");
  params.delete("hash");

  const checkString = [...params.entries()]
    .map(([k, v]) => `${k}=${v}`)
    .sort()
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = createHmac("sha256", secret).update(checkString).digest();
  if (!timingSafeEqual(expected, Buffer.from(hash, "hex"))) throw new AuthError("bad signature");

  const authDate = Number(params.get("auth_date"));
  const age = now / 1000 - authDate;
  if (!authDate || age > maxAgeSec || age < -60) throw new AuthError("expired");

  let user: TgUser;
  try {
    user = JSON.parse(params.get("user") ?? "");
  } catch {
    throw new AuthError("no user");
  }
  if (!Number.isSafeInteger(user?.id)) throw new AuthError("no user");
  return { user, startParam: params.get("start_param") ?? undefined };
}

export function signInitData(fields: Record<string, string>, botToken: string): string {
  const checkString = Object.entries(fields).map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = createHmac("sha256", secret).update(checkString).digest("hex");
  return new URLSearchParams({ ...fields, hash }).toString();
}
