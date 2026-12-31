import { NextResponse } from "next/server";
import { db } from "./db";
import { env } from "./env";
import { AuthError, validateInitData } from "./initData";

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Личность берётся ТОЛЬКО из подписанного initData в заголовке Authorization: tma <initData>. */
export async function authenticate(req: Request) {
  const header = req.headers.get("authorization") ?? "";
  if (!header.startsWith("tma ")) throw new AuthError("no initData");
  const { user, startParam } = validateInitData(
    header.slice(4), env("BOT_TOKEN"), Number(process.env.INIT_DATA_MAX_AGE_SEC) || 86_400,
  );
  const id = String(user.id);
  const data = { username: user.username ?? null, firstName: user.first_name ?? null };
  return db.user.upsert({
    where: { id },
    create: { id, ...data, source: startParam?.slice(0, 64) ?? null },
    update: data,
  });
}

export function handle<C>(fn: (req: Request, ctx: C) => Promise<unknown>) {
  return async (req: Request, ctx: C) => {
    try {
      return NextResponse.json(await fn(req, ctx));
    } catch (e) {
      if (e instanceof AuthError)
        return NextResponse.json({ error: "Откройте приложение заново из бота" }, { status: 401 });
      if (e instanceof ApiError)
        return NextResponse.json({ error: e.message }, { status: e.status });
      console.error(e);
      return NextResponse.json({ error: "Внутренняя ошибка" }, { status: 500 });
    }
  };
}

const hits = new Map<string, number[]>();
/** Простой лимит в памяти одного процесса. При нескольких инстансах замените на Redis. */
export function rateLimit(key: string, max: number, windowMs = 60_000) {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) throw new ApiError(429, "Слишком много запросов, подождите минуту");
  hits.set(key, [...recent, now]);
}
