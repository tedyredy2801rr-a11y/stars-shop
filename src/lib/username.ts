/** Принимает "@name", "name", "t.me/name" и возвращает name в нижнем регистре или null. */
export function normalizeUsername(input: string): string | null {
  const v = input.trim().replace(/^(https?:\/\/)?t\.me\//i, "").replace(/^@/, "");
  return /^[a-zA-Z][a-zA-Z0-9_]{3,31}$/.test(v) ? v.toLowerCase() : null;
}
