import { PAYMENT_METHODS } from "@/config/payments";
import { manualPayments } from "@/server/env";
import { handle } from "@/server/http";
import { walletFor } from "@/server/orders";
import { currentCatalog } from "@/server/settings";

export const dynamic = "force-dynamic";
export const GET = handle(async () => ({
  products: (await currentCatalog()).products,
  manual: manualPayments(),
  methods: PAYMENT_METHODS.filter((m) => {
    try { walletFor(m); return true; } catch { return false; } // только настроенные
  }).map(({ id, label, network, warning }) => ({ id, label, network, warning })),
}));
