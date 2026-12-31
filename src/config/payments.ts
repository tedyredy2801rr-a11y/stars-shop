/** Ровно 8 методов оплаты. Адреса кошельков берутся из .env. */
export type PaymentMethodId =
  | "USDT_ETH" | "USDT_TON" | "USDT_POL" | "USDT_BSC" | "USDT_TRX"
  | "USDC_ETH" | "USDC_BASE" | "USDC_POL";

export interface PaymentMethod {
  id: PaymentMethodId;
  label: string;
  token: "USDT" | "USDC";
  network: string;
  walletEnv: string;
  /** Контракт токена (для TON — jetton master). ЗАМЕНИТЕ и сверьте по сайту эмитента. */
  contract: string;
  /** Проверьте по контракту перед продакшеном: у BSC-USDT 18 знаков, у остальных здесь 6. */
  decimals: number;
  confirmations: number;
  supportsMemo: boolean;
  warning: string;
}

const warn = (token: string, network: string) =>
  `Отправляйте только ${token} в сети ${network}. Перевод другой монеты или по другой сети может быть потерян безвозвратно.`;

const m = (
  id: PaymentMethodId, label: string, token: "USDT" | "USDC", network: string,
  walletEnv: string, decimals: number, confirmations: number, supportsMemo = false,
): PaymentMethod => ({
  id, label, token, network, walletEnv, decimals, confirmations, supportsMemo,
  contract: `REPLACE_AND_VERIFY_${id}_${id === "USDT_TON" ? "JETTON_MASTER" : "CONTRACT"}`,
  warning: warn(token, network),
});

export const PAYMENT_METHODS: readonly PaymentMethod[] = [
  m("USDT_ETH", "USDT ETH", "USDT", "Ethereum (ERC-20)", "WALLET_ETH", 6, 12),
  m("USDT_TON", "USDT TON", "USDT", "TON", "WALLET_TON", 6, 1, true),
  m("USDT_POL", "USDT POL", "USDT", "Polygon PoS", "WALLET_POL", 6, 64),
  m("USDT_BSC", "USDT BSC", "USDT", "BNB Smart Chain (BEP-20)", "WALLET_BSC", 18, 15),
  m("USDT_TRX", "USDT TRX", "USDT", "TRON (TRC-20)", "WALLET_TRX", 6, 20),
  m("USDC_ETH", "USDC eth", "USDC", "Ethereum (ERC-20)", "WALLET_ETH", 6, 12),
  m("USDC_BASE", "usdc base", "USDC", "Base", "WALLET_BASE", 6, 20),
  m("USDC_POL", "usdc pole", "USDC", "Polygon PoS", "WALLET_POL", 6, 64),
];

export const getMethod = (id: string) => PAYMENT_METHODS.find((x) => x.id === id);
