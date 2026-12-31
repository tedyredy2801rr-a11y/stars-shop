import { isAdmin } from "@/server/admin";
import { authenticate, handle } from "@/server/http";

export const GET = handle(async (req) => {
  const user = await authenticate(req);
  return { username: user.username, admin: await isAdmin(user.id, user.username) };
});
