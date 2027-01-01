// Доводит старую таблицу AdminAlert до текущей схемы, чтобы `prisma db push` не останавливался
// на предупреждении о новом уникальном индексе. Повторный запуск ничего не меняет.
import pg from "pg";

export const SQL = `
DO $$
BEGIN
  IF to_regclass('"AdminAlert"') IS NULL THEN RETURN; END IF;
  ALTER TABLE "AdminAlert" ADD COLUMN IF NOT EXISTS "orderId" TEXT;
  ALTER TABLE "AdminAlert" ADD COLUMN IF NOT EXISTS "action" TEXT;
  IF to_regclass('"AdminAlert_orderId_action_key"') IS NULL THEN
    -- дубли уведомлений (не заказы и не платежи): оставляем по одному
    DELETE FROM "AdminAlert" a USING "AdminAlert" b
      WHERE a."orderId" = b."orderId" AND a."action" = b."action" AND a."id" > b."id";
    CREATE UNIQUE INDEX "AdminAlert_orderId_action_key" ON "AdminAlert" ("orderId", "action");
  END IF;
END $$;`;

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query(SQL);
} finally {
  await client.end();
}
