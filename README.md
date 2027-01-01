# Stars & Premium Mini App

## Структура
```
prisma/schema.prisma            база
src/config/pricing.ts           цены и наценка
src/config/payments.ts          8 методов: сеть, контракт, decimals, предупреждение
src/server/initData.ts          проверка подписи Telegram
src/server/orders.ts            создание заказа, уникальная сумма, таймер
src/server/payments/            PaymentProvider (HMAC-вебхук) и зачёт платежа
src/server/fulfillment.ts       FulfillmentService: выдача, повторы, ручная очередь
src/app/api/                    API, вебхук /api/webhooks/payment
src/app/page.tsx, components/   интерфейс Mini App
src/bot/index.ts                бот grammY + воркер (выдача, уведомления, истечение)
scripts/, tests/
```

## Цены и курс
`src/config/pricing.ts`: `cost` (закупка) и `usd` (продажа). Рубли = `usd × курс ЦБ`, вверх до кратного 5.
Курс берётся с cbr-xml-daily.ru (проверка раз в минуту, приложение обновляется каждые 30 секунд; `RATE_URL` заменяет источник). Оплата идёт в USDT/USDC по цене `usd`.

## Админ-режим
Ники из `ADMIN_USERNAMES` (и ID из `ADMIN_IDS`) видят вкладку «Админ»: статистика, свой курс, наценка, цены,
ручная очередь, заказы, несопоставленные платежи. Права закрепляются за первым вошедшим ID:
зайдите сами сразу после запуска. После обновления выполните `npm run db:push`.

## Сервер (ПК не нужен)
Залить репозиторий на GitHub → Railway «Deploy from GitHub» (используется `Dockerfile`) → переменные
`BOT_TOKEN`, `DATABASE_URL`, `WALLET_*` → Settings → Networking → Generate Domain → Redeploy.
`APP_ENV` не задавать. Ручной режим: «Я оплатил» у покупателя → вам сообщение с кнопками
«Деньги пришли» → затем «Отправил» после покупки на Fragment.

## Локальный запуск
```bash
npm install
cp .env.example .env       # BOT_TOKEN, DATABASE_URL, PAYMENT_WEBHOOK_SECRET
# для локальных тестов раскомментируйте в .env строки в конце файла
npm run db:push
npm run dev                # Mini App
npm run bot                # второй терминал: бот и воркер (без него нет выдачи и уведомлений)
npm run simulate -- <orderId>        # тестовая оплата
npm run simulate -- <orderId> under  # недоплата
```
Для открытия в обычном браузере: `npm run dev:initdata`, вставьте вывод в `NEXT_PUBLIC_DEV_INIT_DATA`.
Получатель `nouser...` не находится, `failme...` имитирует ошибку выдачи.

## Запуск на сервере
HTTPS-домен в `WEBAPP_URL`; `APP_ENV=production`; `npm run build && npm start` плюс **один** процесс `npm run bot`.

## Вебхук платежей
`POST /api/webhooks/payment`, заголовки `x-timestamp` (unix, сек) и
`x-signature = hex(HMAC_SHA256(PAYMENT_WEBHOOK_SECRET, timestamp + "." + body))`.
```json
{"method":"USDT_TON","txHash":"...","to":"адрес","tokenContract":"...",
 "amount":"1500100","confirmations":1,"blockTime":1798574400,"memo":"S1A2...","orderId":"необязательно"}
```
- `amount` в минимальных единицах токена; индексатор передаёт только успешные транзакции.
- Адреса TON и TRON должны приходить в том же формате, что в `.env` и конфиге.
- Ручная проверка: `GET {PAYMENT_PROVIDER_URL}/payments?orderId&method&address&amount&memo` возвращает массив таких же объектов.
- Одна транзакция = один перевод (ключ `method + txHash`).

## Контракт сервиса выдачи (`*_MODE=http`)
- `GET /recipient?username=&kind=STARS|PREMIUM` → `{name, avatarUrl?}` или 404.
- `POST /deliver` `{orderId, username, kind, quantity}`, заголовок `Idempotency-Key` → `{id}`.
  Сервис **обязан** не отправлять второй раз при том же ключе. 4xx (кроме 408/409) означает «точно не отправлено».

## Ограничения
- **Выдачи и поиска получателей из коробки нет:** нужен ваш сервис по контракту выше.
- **Блокчейн сам не читается:** нужен индексатор или криптошлюз.
- **Недоплата** определяется по memo (TON) или `orderId` от шлюза. В остальных сетях сумма служит
  идентификатором, поэтому неполный платёж попадает админам как «несопоставленный».
  Чтобы закрыть это, нужен шлюз с отдельным адресом на каждый заказ.
- Лимиты запросов хранятся в памяти одного инстанса.

## Перед продакшеном
- [ ] Заменить и сверить все 8 контрактов / jetton master, проверить decimals.
- [ ] Добавить недостающие пакеты Stars и перепроверить цены по рынку.
- [ ] Проверить confirmations под ваш уровень риска.
- [ ] Прогнать по одному маленькому платежу в каждой сети.
- [ ] Добавить контакт поддержки в FAQ (`src/app/page.tsx`).

Бот: `/queue`, `/retry <id>`, `/refunded <id>` (только `ADMIN_IDS`; сам деньги не переводит).
