/** Гранёная звезда (Stars) и кристалл (Premium): свои фигуры, без чужих логотипов. */
export function Gem({ kind, size = 24, className = "" }: { kind: "STARS" | "PREMIUM"; size?: number; className?: string }) {
  const star = [[50, 4], [62, 36], [96, 38], [69, 59], [79, 93], [50, 73], [21, 93], [31, 59], [4, 38], [38, 36]];
  const crystal = [[50, 3], [86, 28], [86, 72], [50, 97], [14, 72], [14, 28]];
  const pts = kind === "STARS" ? star : crystal;
  const shades = kind === "STARS" ? ["#ffe9a3", "#ffc53d", "#f29a1f"] : ["#cbbdff", "#9a7dff", "#5f3ee0"];
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} aria-hidden="true">
      {pts.map((p, i) => {
        const n = pts[(i + 1) % pts.length];
        return <path key={i} d={`M50 52L${p[0]} ${p[1]}L${n[0]} ${n[1]}Z`} fill={shades[(i * (kind === "STARS" ? 1 : 2)) % 3]} />;
      })}
    </svg>
  );
}

const PATHS = {
  shop: "M4 9h16l-1.2 11H5.2L4 9Zm4 0V7a4 4 0 0 1 8 0v2",
  orders: "M7 3h10v18l-2.5-1.6L12 21l-2.5-1.6L7 21V3Zm3 5h4m-4 4h4",
  faq: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-2.6-11.4a2.7 2.7 0 1 1 3.8 2.5c-.8.4-1.2.9-1.2 1.9m0 3h.01",
  admin: "M4 7h10m4 0h2M4 17h2m4 0h10M16 5v4M8 15v4",
} as const;
export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
