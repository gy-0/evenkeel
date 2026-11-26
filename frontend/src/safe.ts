import type { Overview, SafeSettings, SafeToSpend } from "./api";
import { day } from "./format";

/** The cash block as the backend may send it: today's fields plus, once workstream A lands, `safe`. */
type CashWithSafe = Overview["cash"] & { safe?: SafeToSpend };
type PrefsWithSafe = NonNullable<Overview["prefs"]> & SafeSettings;

const KEY = "plainsight.safe-settings.v1";
export const DEFAULT_TAX_RATE = 25;

/** Visitors without an account keep their tax and cushion choices on this device. */
export function localSafeSettings(): SafeSettings {
  try { return JSON.parse(localStorage.getItem(KEY) || "{}") ?? {}; } catch { return {}; }
}
export function saveLocalSafeSettings(next: SafeSettings) {
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
}

/** A member's saved choices win; before the backend stores them, fall back to this device's copy. */
export function safeSettingsOf(d: Overview | null, local: SafeSettings = localSafeSettings()): SafeSettings {
  const p = d?.prefs as PrefsWithSafe | undefined;
  return { tax: p?.tax ?? local.tax, cushion_months: p?.cushion_months ?? local.cushion_months };
}

const addDays = (iso: string, n: number) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5);

/**
 * Safe to spend: cash − bills before the next money in − taxes set aside − the cushion.
 * The backend computes it (`cash.safe`). Until it does, the same shape is derived from today's fields —
 * 30 days of bills, the existing cushion of essentials, no tax — so the arithmetic still adds up exactly.
 */
export function safeOf(d: Overview, settings: SafeSettings = {}): SafeToSpend {
  const server = (d.cash as CashWithSafe).safe;
  if (server) return server;
  const cash = d.cash.available_cents;
  const bills = d.cash.due_30_cents;
  const baseMonths = d.cash.cushion_months ?? 3;
  const months = settings.cushion_months ?? baseMonths;
  const essentials = d.review?.profile.essentials_cents ?? (baseMonths ? Math.round((d.cash.cushion_cents ?? 0) / baseMonths) : 0);
  const cushion = months === baseMonths ? d.cash.cushion_cents ?? 0 : Math.round(Math.max(0, essentials) * months);
  const tax = 0;
  const cents = cash - bills - tax - cushion;
  const days = 30;
  const income = d.forecast?.days.flatMap((x) => x.events.filter((e) => e.kind === "income").map((e) => ({ merchant: e.label, cents: e.cents, date: x.date })))[0] ?? null;
  const oldest = d.transactions.reduce((min, t) => (t.date < min ? t.date : min), d.as_of);
  const history = daysBetween(oldest, d.as_of);
  return {
    cents, until: addDays(d.as_of, days), until_kind: "30d", next_income: income, days,
    per_day_cents: cents > 0 ? Math.floor(cents / days) : 0,
    cash_cents: cash, bills_cents: bills, tax_cents: tax, tax_rate_pct: settings.tax?.rate_pct ?? 0, self_employed: !!settings.tax?.self_employed,
    cushion_cents: cushion, cushion_months: months, irregular: d.income.irregular,
    provisional: history < 60, provisional_reason: history < 60 ? `Based on ${history} days of history; it firms up after 60.` : null,
  };
}

/** Whether the numbers come from the backend's own calculation (and so already include taxes). */
export const serverSafe = (d: Overview) => !!(d.cash as CashWithSafe).safe;

/** "until Dec 1" / "12月1日下一笔钱进来前". */
export function safeHeading(s: SafeToSpend, zh: boolean): string {
  const when = day(s.until, false);
  if (s.until_kind === "income") return zh ? `${when}下一笔钱进来前，能放心花` : `Safe to spend until ${when}`;
  return zh ? `到${when}，能放心花` : `Safe to spend through ${when}`;
}

/** The provisional note, in the app's language. Server reasons are English; Chinese gets a plain equivalent. */
export function provisionalNote(s: SafeToSpend, zh: boolean): string | null {
  if (!s.provisional) return null;
  if (!zh) return s.provisional_reason ?? "Based on limited history so far.";
  const m = s.provisional_reason?.match(/(\d+) days/);
  return m ? `目前只有 ${m[1]} 天的记录，满 60 天后会更准。` : "数据还不多，先按保守的估算。";
}
