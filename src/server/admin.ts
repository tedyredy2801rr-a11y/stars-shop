import { db } from "./db";
import { adminIds, adminUsernames } from "./env";

/**
 * Админ: ID из ADMIN_IDS или @username из ADMIN_USERNAMES. Username закрепляется за первым вошедшим ID,
 * поэтому смена или перехват ника не передаёт права другому человеку.
 * username должен приходить только из подписанного initData или обновления Telegram.
 */
export async function isAdmin(userId: string, username?: string | null): Promise<boolean> {
  if (adminIds().includes(userId)) return true;
  const name = username?.toLowerCase();
  const bound = await db.admin.findUnique({ where: { userId } });
  if (bound) return adminUsernames().includes(bound.username);
  if (!name || !adminUsernames().includes(name)) return false;
  await db.admin.createMany({ data: [{ username: name, userId }], skipDuplicates: true });
  return (await db.admin.findUnique({ where: { username: name } }))?.userId === userId;
}

export async function allAdminIds(): Promise<string[]> {
  const bound = await db.admin.findMany({ where: { username: { in: adminUsernames() } } });
  return [...new Set([...adminIds(), ...bound.map((a) => a.userId)])];
}
