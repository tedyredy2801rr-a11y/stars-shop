export const STATUS_LABELS = {
  pending: "Ожидает оплаты",
  detected: "Проверяем платёж",
  confirmed: "Оплата подтверждена",
  delivering: "Выдаём",
  completed: "Выполнен",
  expired: "Время оплаты истекло",
  underpaid: "Получено меньше нужной суммы",
  failed: "Ошибка выдачи",
} as const;
export type Status = keyof typeof STATUS_LABELS;
