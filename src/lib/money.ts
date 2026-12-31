/** Все суммы считаются в BigInt: у 18-значных токенов number и Int64 переполняются. */
export function parseUnits(value: string, decimals: number): bigint {
  if (!/^\d+(\.\d+)?$/.test(value)) throw new Error(`Bad amount: ${value}`);
  const [int, frac = ""] = value.split(".");
  if (frac.length > decimals) throw new Error(`Too many decimals: ${value}`);
  return BigInt(int + frac.padEnd(decimals, "0"));
}

export function formatUnits(units: bigint, decimals: number): string {
  const s = units.toString().padStart(decimals + 1, "0");
  const int = s.slice(0, s.length - decimals);
  const frac = s.slice(s.length - decimals).replace(/0+$/, "");
  return frac ? `${int}.${frac}` : int;
}
