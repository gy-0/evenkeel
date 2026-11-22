export function money(cents: number, currency = "USD", exact = false): string {
  const prefix = currency === "CAD" ? "C$" : "$";
  const abs = Math.abs(cents) / 100;
  const digits = exact && abs % 1 !== 0 ? 2 : 0;
  const s = abs.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return (cents < 0 ? "-" : "") + prefix + s;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function day(iso: string | null | undefined, withYear = true): string {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}${withYear ? ", " + y : ""}`;
}

export function month(ym: string, short = true): string {
  const [y, m] = ym.split("-").map(Number);
  return short ? MONTHS[m - 1] : `${MONTHS[m - 1]} ${y}`;
}

export function scheduleName(s: string): string {
  return s === "monthly" ? "on the 1st" : "on the 1st and 15th";
}
