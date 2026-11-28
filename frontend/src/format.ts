import { getAppLang } from "./i18n";

/** The one currency-symbol rule, the same as the backend's explain.money: C$, ¥, $, else the code ("EUR 12"). */
export function symbol(currency = "USD"): string {
  return currency === "CAD" ? "C$" : currency === "CNY" ? "¥" : currency === "USD" || !currency ? "$" : `${currency} `;
}

/** The typographic minus every screen shows, never a hyphen. */
const MINUS = "−";

/** Cents as text: whole dollars, or with cents when `exact` and there are some. Negative amounts carry "−". */
export function money(cents: number, currency = "USD", exact = false): string {
  const abs = Math.abs(cents) / 100;
  const digits = exact && abs % 1 !== 0 ? 2 : 0;
  const s = abs.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return (cents < 0 ? MINUS : "") + symbol(currency) + s;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function day(iso: string | null | undefined, withYear = true): string {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-").map(Number);
  if (getAppLang() === "zh") return `${withYear ? y + "年" : ""}${m}月${d}日`;
  return `${MONTHS[m - 1]} ${d}${withYear ? ", " + y : ""}`;
}

export function month(ym: string, short = true): string {
  const [y, m] = ym.split("-").map(Number);
  if (getAppLang() === "zh") return short ? `${m}月` : `${y}年${m}月`;
  return short ? MONTHS[m - 1] : `${MONTHS[m - 1]} ${y}`;
}

const CAT_ZH: Record<string, string> = {
  "Food & drink": "餐饮", Shopping: "购物", Entertainment: "娱乐", Travel: "旅行", Transportation: "交通", Health: "医疗健康",
  "Personal care": "个人护理", Home: "家居", "Services & subscriptions": "服务与订阅", "Rent & utilities": "房租水电",
  "Loan payments": "贷款还款", "Bank fees": "银行费用", "Taxes & government": "税费", Other: "其他", Income: "收入",
  "Transfers in": "转入", "Transfers out": "转出", "Everything else": "其他",
};
/** A category's display name in the app's language. */
export const catName = (name: string, zh: boolean) => (zh ? CAT_ZH[name] ?? name : name);

export function scheduleName(s: string): string {
  return s === "monthly" ? "on the 1st" : "on the 1st and 15th";
}

export function pretty(s: string): string {
  if (/usataxpymt|eftps/i.test(s)) return "IRS estimated tax";
  if (/autopay payment|payment thank you/i.test(s)) return "Card payment";
  if (/riverside properties rent/i.test(s)) return "Riverside Properties";
  if (/geico auto insurance/i.test(s)) return "GEICO";
  const t = s.replace(/^(PRE-AUTH DEBIT|POS|ACH|ZELLE PAYMENT TO)\s+/i, "").replace(/\s+(AUTOPAY|PMT|PREMIUM|SUBSCRIPTION|INC)\b.*$/i, "");
  const fixed = t.replace(/\bMktplace\b/gi, "Marketplace").replace(/\bFastpass\b/gi, "FastPass").replace(/\bGeico\b/gi, "GEICO");
  if (fixed !== fixed.toUpperCase()) return fixed;
  return fixed.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\bT-mobile\b/, "T-Mobile")
    .replace(/\b(Td|Cvs|Rbc|Bmo|Irs|Cra|Heb|Usa|Ach|Atm|Rei|Pge|Att|Geico)\b/g, (w) => w.toUpperCase());
}

/** Short labels for axes and bars: $1.2k, $45k, −$3k. */
export function compact(cents: number, currency: string): string {
  const v = Math.abs(cents) / 100, sign = cents < 0 ? MINUS : "", p = symbol(currency);
  if (v >= 1000) return sign + p + (v / 1000).toFixed(v >= 10000 ? 0 : 1).replace(/\.0$/, "") + "k";
  return sign + p + Math.round(v);
}

export const CATEGORY_LABELS: Record<string, string> = {
  INCOME: "Income", TRANSFER_IN: "Transfers in", TRANSFER_OUT: "Transfers out", LOAN_PAYMENTS: "Loan payments", BANK_FEES: "Bank fees",
  ENTERTAINMENT: "Entertainment", FOOD_AND_DRINK: "Food & drink", GENERAL_MERCHANDISE: "Shopping", HOME_IMPROVEMENT: "Home", MEDICAL: "Health",
  PERSONAL_CARE: "Personal care", GENERAL_SERVICES: "Services & subscriptions", GOVERNMENT_AND_NON_PROFIT: "Taxes & government",
  TRANSPORTATION: "Transportation", TRAVEL: "Travel", RENT_AND_UTILITIES: "Rent & utilities", OTHER: "Other",
};
