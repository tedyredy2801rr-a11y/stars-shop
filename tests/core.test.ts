import assert from "node:assert/strict";
import { test } from "node:test";
import { PAYMENT_METHODS } from "../src/config/payments";
import { PREMIUM_PLANS, STARS_PACKAGES } from "../src/config/pricing";
import { getCatalog, toRub, withMarkup } from "../src/lib/catalog";
import { formatUnits, parseUnits } from "../src/lib/money";
import { normalizeUsername } from "../src/lib/username";
import { AuthError, signInitData, validateInitData } from "../src/server/initData";

const now = Math.floor(Date.now() / 1000);
const fields = { auth_date: String(now), user: JSON.stringify({ id: 7 }), start_param: "ad1", signature: "x" };

test("initData: верный, подделанный, просроченный", () => {
  const ok = signInitData(fields, "1:token");
  assert.equal(validateInitData(ok, "1:token").user.id, 7);
  assert.equal(validateInitData(ok, "1:token").startParam, "ad1");
  assert.throws(() => validateInitData(ok, "2:other"), AuthError);
  assert.throws(() => validateInitData(ok.replace("%22id%22%3A7", "%22id%22%3A8"), "1:token"), AuthError);
  assert.throws(() => validateInitData(signInitData({ ...fields, auth_date: String(now - 90_000) }, "1:token"), "1:token"), AuthError);
});

test("суммы и наценка", () => {
  assert.equal(formatUnits(parseUnits("22.50", 18), 18), "22.5");
  assert.equal(withMarkup("1.12", 0), "1.12");
  assert.equal(withMarkup("1.12", 5), "1.18");
});

test("username", () => {
  assert.equal(normalizeUsername(" @Durov "), "durov");
  assert.equal(normalizeUsername("t.me/durov"), "durov");
  assert.equal(normalizeUsername("bad name"), null);
});

test("ровно 8 методов и цены со скриншота", () => {
  assert.deepEqual(PAYMENT_METHODS.map((m) => m.label),
    ["USDT ETH", "USDT TON", "USDT POL", "USDT BSC", "USDT TRX", "USDC eth", "usdc base", "usdc pole"]);
  assert.equal(getCatalog().filter((p) => p.kind === "STARS").length, 10);
  for (const p of [...STARS_PACKAGES, ...PREMIUM_PLANS]) assert.ok(Number(p.usd) > Number(p.cost));
});

test("рубли округляются вверх до 5", () => {
  assert.equal(toRub("16.00", 84.535625), 1355); // 1352.57
  assert.equal(toRub("10.00", 100), 1000);
  assert.equal(toRub("18.27", 82.081), 1500);
  assert.equal(getCatalog(82.081).find((p) => p.sku === "stars_1000")!.rub, 1500);
});
