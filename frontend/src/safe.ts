import type { Overview, SafeSettings, SafeToSpend } from "./api";
import { day } from "./format";

const KEY = "plainsight.safe-settings.v1";
export const DEFAULT_TAX_RATE = 25;

/** Visitors without an account keep their tax and cushion choices on this device (and send them with each request). */
export function localSafeSettings(): SafeSettings {
  try { return JSON.parse(localStorage.getItem(KEY) || "{}") ?? {}; } catch { return {}; }
}
export function saveLocalSafeSettings(next: SafeSettings) {
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
}

/** The choices behind the number: what the backend says it used, else this device's copy. "Automatic" is undefined. */
export function safeSettingsOf(d: Overview | null, local: SafeSettings = localSafeSettings()): SafeSettings {
  const s = d?.cash.safe?.settings;
  if (!s) return local;
  return {
    tax: s.tax && s.tax.self_employed !== null ? { self_employed: s.tax.self_employed, rate_pct: s.tax.rate_pct } : undefined,
    cushion_months: s.cushion_months ?? undefined,
  };
}

const addDays = (iso: string, n: number) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5);

/**
 * Safe to spend: cash − bills before the next money in − taxes set aside − the cushion. The backend computes it
 * (`cash.safe`) and that is what every screen shows. Only an older backend without it gets this stand-in, derived
 * from today's fields (30 days of bills, the existing cushion, no tax) so the arithmetic still adds up exactly.
 */
export function safeOf(d: Overview, settings: SafeSettings = {}): SafeToSpend | null {
  if (d.cash.planning_available === false || d.cash.safe === null || d.cash.available_cents === null || (d.cash.balance_status && d.cash.balance_status !== "complete")) return null;
  if (d.cash.safe) return d.cash.safe;
  const cash = d.cash.available_cents;
  const bills = d.cash.due_30_cents;
  const baseMonths = d.cash.cushion_months ?? 3;
  const months = settings.cushion_months ?? baseMonths;
  const essentials = d.review?.profile.essentials_cents ?? (baseMonths ? Math.round((d.cash.cushion_cents ?? 0) / baseMonths) : 0);
  const cushion = months === baseMonths ? d.cash.cushion_cents ?? 0 : Math.round(Math.max(0, essentials) * months);
  // the cushion is a target: it holds back only what's left after bills, so safe is 0 (not negative) until it fills
  const held = Math.min(cushion, Math.max(0, cash - bills));
  const cents = cash - bills - held;
  const days = 30;
  const income = d.forecast?.days.flatMap((x) => x.events.filter((e) => e.kind === "income").map((e) => ({ merchant: e.label, cents: e.cents, date: x.date })))[0] ?? null;
  const oldest = d.transactions.reduce((min, t) => (t.date < min ? t.date : min), d.as_of);
  const history = daysBetween(oldest, d.as_of);
  return {
    cents, until: addDays(d.as_of, days), until_kind: "30d", next_income: income, days,
    per_day_cents: cents > 0 ? Math.floor(cents / days) : 0,
    cash_cents: cash, bills_cents: bills, bills_after_income_cents: 0, bills: [],
    tax_cents: 0, tax_estimate_cents: 0, tax_held_cents: 0, tax_rate_pct: settings.tax?.rate_pct ?? DEFAULT_TAX_RATE,
    self_employed: false, self_employed_source: "default",
    cushion_cents: held, cushion_target_cents: cushion, shortfall: cash - bills < 0, cushion_months: months, cushion_source: settings.cushion_months !== undefined ? "user" : "auto",
    essentials_cents: Math.max(0, essentials), irregular: d.income.irregular, history_days: history,
    provisional: history < 60,
    provisional_reason: history < 60 ? `Based on ${history} days of history; it firms up after 60.` : null,
    provisional_reason_zh: history < 60 ? `目前只有 ${history} 天的记录，满 60 天后会更准。` : null,
    settings: { tax: { self_employed: settings.tax?.self_employed ?? null, rate_pct: settings.tax?.rate_pct ?? DEFAULT_TAX_RATE }, cushion_months: settings.cushion_months ?? null, hidden: [] },
  };
}

/** "Safe to spend until Dec 1" / "12月1日下一笔钱进来前，能放心花". */
/** A per-day figure only makes sense when the next income date is predicted — and when the window is long enough
 * for a daily pace to read naturally. Over three or four days the total is the intuitive frame ("C\,705 until
 * Sunday"), not an absurd-sounding daily rate ("C\,235 a day"); the arithmetic is identical, only the telling changes. */
export function showPerDay(s: SafeToSpend): boolean {
  return s.per_day_cents > 0 && s.days >= 5 && s.until_kind === "income";
}

export function safeHeading(s: SafeToSpend, zh: boolean): string {
  const when = day(s.until, false);
  if (s.until_kind === "income") return zh ? `${when}下一笔钱进来前，能放心花` : `Safe to spend until ${when}`;
  return zh ? `到${when}，能放心花` : `Safe to spend through ${when}`;
}

/** The provisional note, in the app's language. */
export function provisionalNote(s: SafeToSpend, zh: boolean): string | null {
  if (!s.provisional) return null;
  if (zh) return s.provisional_reason_zh ?? "数据还不多，先按保守的估算。";
  return s.provisional_reason ?? "Based on limited history so far.";
}
