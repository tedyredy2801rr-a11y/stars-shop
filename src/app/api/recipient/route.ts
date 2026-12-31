import { z } from "zod";
import { normalizeUsername } from "@/lib/username";
import { ApiError, authenticate, handle, rateLimit } from "@/server/http";
import { findRecipient } from "@/server/recipient";

const body = z.object({ username: z.string().max(64), kind: z.enum(["STARS", "PREMIUM"]) });

export const POST = handle(async (req) => {
  const user = await authenticate(req);
  rateLimit(`recipient:${user.id}`, 20);
  const parsed = body.safeParse(await req.json().catch(() => null));
  const username = parsed.success ? normalizeUsername(parsed.data.username) : null;
  if (!parsed.success || !username) throw new ApiError(400, "Некорректный @username");
  const recipient = await findRecipient(username, parsed.data.kind);
  if (!recipient) throw new ApiError(404, "Пользователь не найден");
  return recipient;
});
